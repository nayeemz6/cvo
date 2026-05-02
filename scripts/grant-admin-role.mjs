import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

function requiredEnv(name, fallbackNames = []) {
  const directValue = process.env[name]

  if (directValue) {
    return directValue
  }

  for (const fallbackName of fallbackNames) {
    const fallbackValue = process.env[fallbackName]
    if (fallbackValue) {
      return fallbackValue
    }
  }

  throw new Error(`Missing required environment variable: ${name}`)
}

function getPrivateKey() {
  return requiredEnv('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n')
}

function getProjectId() {
  return requiredEnv('FIREBASE_PROJECT_ID', ['NEXT_PUBLIC_FIREBASE_PROJECT_ID'])
}

function initializeFirebaseAdmin() {
  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: getProjectId(),
        clientEmail: requiredEnv('FIREBASE_CLIENT_EMAIL'),
        privateKey: getPrivateKey(),
      }),
    })
  }
}

async function main() {
  const email = process.argv[2]

  if (!email) {
    throw new Error('Usage: node scripts/grant-admin-role.mjs your-admin@email.com')
  }

  initializeFirebaseAdmin()

  const auth = getAuth()
  const db = getFirestore()
  const user = await auth.getUserByEmail(email)

  const currentClaims = user.customClaims || {}

  await auth.setCustomUserClaims(user.uid, {
    ...currentClaims,
    admin: true,
    role: 'admin',
  })

  await db.collection('users').doc(user.uid).set(
    {
      uid: user.uid,
      email: user.email || email,
      role: 'admin',
      isAdmin: true,
      updatedAt: new Date(),
    },
    { merge: true }
  )

  console.log(`Admin access granted to ${email} (${user.uid}).`)
  console.log('Ask the user to sign out and sign back in so the new token claims are applied.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
