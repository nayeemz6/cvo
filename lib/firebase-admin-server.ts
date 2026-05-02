import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

function readEnv(name: string, fallbackNames: string[] = []) {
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

function getProjectId() {
  return readEnv('FIREBASE_PROJECT_ID', ['NEXT_PUBLIC_FIREBASE_PROJECT_ID'])
}

function getClientEmail() {
  return normalizeSecretValue(readEnv('FIREBASE_CLIENT_EMAIL', ['GA_CLIENT_EMAIL']))
}

function getPrivateKey() {
  return normalizePrivateKey(readEnv('FIREBASE_PRIVATE_KEY', ['GA_PRIVATE_KEY']))
}

function normalizeSecretValue(value: string) {
  const trimmed = value.trim()

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }

  return trimmed
}

function normalizePrivateKey(value: string) {
  return normalizeSecretValue(value)
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
}

function getStorageBucketName() {
  return readEnv('FIREBASE_STORAGE_BUCKET', ['NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET'])
}

function getAdminApp() {
  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: getProjectId(),
        clientEmail: getClientEmail(),
        privateKey: getPrivateKey(),
      }),
    })
  }

  return getApps()[0]
}

export function getFirebaseAdminAuth() {
  return getAuth(getAdminApp())
}

export function getFirebaseAdminDb() {
  return getFirestore(getAdminApp())
}

export function getFirebaseAdminStorageBucket() {
  return getStorage(getAdminApp()).bucket(getStorageBucketName())
}
