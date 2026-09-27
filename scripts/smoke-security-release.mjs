import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

const api = process.env.SMOKE_API_URL
const web = process.env.SMOKE_WEB_URL
if (!api || !process.env.WEB_PROXY_SECRET) throw new Error('Provide SMOKE_API_URL and WEB_PROXY_SECRET.')
initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY?.replaceAll('\\n', '\n'),
}) })
const auth = getAuth()
const db = getFirestore()
const uid = `deployment-smoke-${randomUUID()}`
let created = false
let idToken
const cv = { raw_cv_text: 'Deployment Test\nSoftware Developer\nSkills: Python, SQL, Git\nExperience: Built Python applications and wrote automated tests.',
  job_description: 'Software developer needed to build Python applications, work with SQL, and write automated tests.' }

async function call(path, { body, trusted = true, throughWeb = false, native = false } = {}) {
  const headers = { authorization: `Bearer ${idToken}`, 'content-type': 'application/json', 'x-client-platform': native ? 'android' : 'web' }
  if (trusted && !throughWeb && !native) headers['x-cvo-web-secret'] = process.env.WEB_PROXY_SECRET
  const response = await fetch(`${throughWeb ? web + '/api/backend' : api}${path}`, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(180000),
  })
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { message: text.slice(0, 200) } }
  return { status: response.status, data }
}

try {
  await auth.createUser({ uid, displayName: 'Deployment smoke test' })
  created = true
  const customToken = await auth.createCustomToken(uid)
  const tokenResponse = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  })
  assert.equal(tokenResponse.status, 200, 'Test account sign-in')
  idToken = (await tokenResponse.json()).idToken
  const userRef = db.collection('users').doc(uid)
  await userRef.set({ uid, active: false, role: 'user', isPremium: false })
  assert.equal((await call('/api/tool-usage/cvOptimizer')).status, 403, 'Suspension enforced')
  console.log('PASS: suspended account rejected')
  await userRef.update({ active: true })
  const usage = await call('/api/tool-usage/cvOptimizer')
  assert.equal(usage.status, 200, 'Usage endpoint')
  console.log('PASS: authenticated usage status')
  assert.equal((await call('/api/cv/analyze-job-fit', { body: cv, trusted: false })).status, 403, 'Spoofed web platform rejected')
  console.log('PASS: forged web header rejected before generation')
  assert.equal((await call('/api/notifications/dispatch', { body: {
    userId: uid, email: 'nobody@example.com', type: 'account_suspended',
    title: 'Do not send', message: 'Test must be blocked', preferences: { emailEnabled: true },
  } })).status, 403, 'Unprivileged email rejected')
  console.log('PASS: arbitrary email dispatch rejected without sending')
  if (usage.data.limited && usage.data.limit !== null) {
    await db.collection('server_tool_usage').doc(uid).collection('tools').doc('cvOptimizer').set({
      date: new Date().toISOString().slice(0, 10), count: usage.data.limit, pending: {},
    })
    assert.equal((await call('/api/cv/analyze-job-fit', { body: cv })).status, 429, 'Server daily quota enforced')
    console.log('PASS: exhausted daily quota rejected before generation')
  }
  if (web) {
    assert.equal((await call('/api/tool-usage/cvOptimizer', { throughWeb: true })).status, 200, 'Website proxy authentication')
    console.log('PASS: live website proxy and secret mapping')
  }
  if (process.env.SMOKE_EXERCISE_AI === '1') {
    // Only this synthetic account receives temporary access; no real customer is modified.
    await db.collection('server_tool_usage').doc(uid).collection('tools').doc('cvOptimizer').delete()
    await userRef.update({ isPremium: true, subscriptionStatus: 'manual', premiumExpiry: new Date(Date.now() + 3600000) })
    assert.equal((await call('/api/cv/analyze-job-fit', { body: cv, throughWeb: Boolean(web) })).status, 200, 'Optimizer generation')
    const historyRef = db.collection('cvs').doc(uid)
    const before = (await historyRef.get()).data()
    assert.equal((await call('/api/cv/analyze-ats-fit', { body: cv, throughWeb: Boolean(web) })).status, 200, 'ATS generation')
    assert.deepEqual((await historyRef.get()).data(), before, 'ATS must preserve optimizer history')
    const profile = (await userRef.get()).data()
    assert.equal(profile.toolUsage.cvOptimizer.totalUses, 1)
    assert.equal(profile.toolUsage.atsChecker.totalUses, 1)
    console.log('PASS: optimizer and ATS complete, preserve history, and count once')
    if (!usage.data.premiumRequired) {
      const pricing = (await db.collection('app_settings').doc('feature_pricing').get()).data() || {}
      const cost = pricing.optimize_analysis_cost ?? 20
      await userRef.update({ isPremium: false, subscriptionStatus: null, premiumExpiry: null, points: cost })
      await db.collection('wallets').doc(uid).set({ user_id: uid, points_balance: cost })
      assert.equal((await call('/api/cv/analyze-ats-fit', { body: cv, native: true })).status, 200, 'Native analysis')
      assert.equal((await db.collection('wallets').doc(uid).get()).data().points_balance, 0, 'Native point charge')
      console.log('PASS: native API uses the configured point charge')
    }
  }
} finally {
  if (created) {
    const ledger = await db.collection('wallet_transactions').where('user_id', '==', uid).get()
    for (const entry of ledger.docs) await entry.ref.delete()
    for (const name of ['server_tool_usage', 'server_notification_deliveries', 'wallets', 'cvs', 'users']) {
      await db.recursiveDelete(db.collection(name).doc(uid))
    }
    await auth.deleteUser(uid)
    console.log('Temporary account and test data removed.')
  }
}
