import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY?.replaceAll('\\n', '\n'),
}) })
const auth = getAuth()
const uid = `earnings-smoke-${randomUUID()}`
let created = false
try {
  await auth.createUser({ uid })
  created = true
  const customToken = await auth.createCustomToken(uid)
  const login = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  })
  assert.equal(login.status, 200)
  const { idToken } = await login.json()
  const headers = { authorization: `Bearer ${idToken}` }
  const url = `${process.env.SMOKE_WEB_URL || 'https://cvoptimizer.com'}/api/backend/api/premium/earnings`
  assert.equal((await fetch(url, { headers })).status, 403, 'Ordinary users cannot read revenue')
  await auth.setCustomUserClaims(uid, { admin: true })
  const response = await fetch(url, { headers })
  assert.equal(response.status, 200, 'Admin can read live Stripe revenue')
  const report = await response.json()
  for (const range of ['1', '7', '30']) assert.ok(Array.isArray(report.periods[range]))
  console.log('PASS: ordinary user denied; admin Stripe report returned for all periods. No payment created.')
} finally {
  if (created) await auth.deleteUser(uid)
}
