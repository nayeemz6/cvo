import { NextRequest, NextResponse } from 'next/server'

import { hasAdminAccess, isProtectedAdminAccount } from '@/lib/admin-access'
import { getFirebaseAdminAuth, getFirebaseAdminDb } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

type AdminUserPatchBody = {
  active?: boolean
  isPremium?: boolean
  premiumInterval?: 'weekly' | 'monthly' | 'yearly' | null
}

type StoredUserRecord = {
  uid?: string
  id?: string
  email?: string
  premiumSince?: Date | null
  premiumInterval?: 'weekly' | 'monthly' | 'yearly' | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPremiumInterval(value: unknown): value is 'weekly' | 'monthly' | 'yearly' {
  return value === 'weekly' || value === 'monthly' || value === 'yearly'
}

function parsePatchBody(value: unknown): AdminUserPatchBody | null {
  if (!isRecord(value)) {
    return null
  }

  const body: AdminUserPatchBody = {}

  if ('active' in value) {
    if (typeof value.active !== 'boolean') {
      return null
    }

    body.active = value.active
  }

  if ('isPremium' in value) {
    if (typeof value.isPremium !== 'boolean') {
      return null
    }

    body.isPremium = value.isPremium
  }

  if ('premiumInterval' in value) {
    if (value.premiumInterval !== null && !isPremiumInterval(value.premiumInterval)) {
      return null
    }

    body.premiumInterval = value.premiumInterval
  }

  if (!('active' in body) && !('isPremium' in body) && !('premiumInterval' in body)) {
    return null
  }

  return body
}

function getBearerToken(request: NextRequest) {
  const authorizationHeader = request.headers.get('authorization')

  if (!authorizationHeader?.startsWith('Bearer ')) {
    return null
  }

  return authorizationHeader.slice('Bearer '.length).trim()
}

async function verifyAdminRequest(request: NextRequest) {
  const token = getBearerToken(request)

  if (!token) {
    return {
      error: NextResponse.json({ message: 'Missing authorization token.' }, { status: 401 }),
      decodedToken: null,
    }
  }

  try {
    const decodedToken = await getFirebaseAdminAuth().verifyIdToken(token)
    const isAdmin = hasAdminAccess({
      claims: decodedToken,
      email: decodedToken.email,
    })

    if (!isAdmin) {
      return {
        error: NextResponse.json({ message: 'Admin access is required.' }, { status: 403 }),
        decodedToken: null,
      }
    }

    return { error: null, decodedToken }
  } catch (error) {
    console.error('Error verifying admin user deletion token:', error)
    return {
      error: NextResponse.json({ message: 'Invalid or expired authorization token.' }, { status: 401 }),
      decodedToken: null,
    }
  }
}

async function resolveUserDocument(userId: string) {
  const db = getFirebaseAdminDb()
  const directRef = db.collection('users').doc(userId)
  const directSnapshot = await directRef.get()

  if (directSnapshot.exists) {
    return {
      ref: directRef,
      snapshot: directSnapshot,
    }
  }

  const [uidMatches, legacyIdMatches] = await Promise.all([
    db.collection('users').where('uid', '==', userId).limit(1).get(),
    db.collection('users').where('id', '==', userId).limit(1).get(),
  ])

  const fallbackSnapshot = !uidMatches.empty
    ? uidMatches.docs[0]
    : !legacyIdMatches.empty
      ? legacyIdMatches.docs[0]
      : null

  if (!fallbackSnapshot) {
    return null
  }

  return {
    ref: fallbackSnapshot.ref,
    snapshot: fallbackSnapshot,
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const authResult = await verifyAdminRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  try {
    const { userId } = await context.params

    if (!userId) {
      return NextResponse.json({ message: 'User ID is required.' }, { status: 400 })
    }

    const resolvedUser = await resolveUserDocument(userId)

    if (!resolvedUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 })
    }

    const { ref: userRef, snapshot } = resolvedUser
    const userData = snapshot.data() as StoredUserRecord

    if (isProtectedAdminAccount(userData?.email)) {
      return NextResponse.json({ message: 'The owner account cannot be deleted from the admin panel.' }, { status: 403 })
    }

    let authDeleted = false

    if (userData?.uid) {
      try {
        await getFirebaseAdminAuth().deleteUser(userData.uid)
        authDeleted = true
      } catch (error) {
        const code =
          typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code || '') : ''

        if (code && code !== 'auth/user-not-found') {
          console.error('Error deleting Firebase Auth user from admin route:', error)
          return NextResponse.json({ message: 'Unable to delete the Firebase Authentication account.' }, { status: 500 })
        }
      }
    }

    await userRef.delete()

    return NextResponse.json({
      success: true,
      data: {
        deleted: true,
        authDeleted,
        profileDeleted: true,
      },
      error: null,
      meta: {},
    })
  } catch (error) {
    console.error('Error deleting admin user:', error)

    const message = error instanceof Error ? error.message : 'Unable to delete this user.'
    return NextResponse.json({ message }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const authResult = await verifyAdminRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  try {
    const { userId } = await context.params

    if (!userId) {
      return NextResponse.json({ message: 'User ID is required.' }, { status: 400 })
    }

    const payload = parsePatchBody(await request.json())

    if (!payload) {
      return NextResponse.json({ message: 'Invalid admin user update payload.' }, { status: 400 })
    }

    const resolvedUser = await resolveUserDocument(userId)

    if (!resolvedUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 })
    }

    const { ref: userRef, snapshot } = resolvedUser
    const userData = snapshot.data() as StoredUserRecord

    if ('active' in payload && isProtectedAdminAccount(userData?.email) && payload.active === false) {
      return NextResponse.json({ message: 'The owner account cannot be suspended from the admin panel.' }, { status: 403 })
    }

    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    }

    if ('active' in payload) {
      updates.active = payload.active
    }

    if ('isPremium' in payload) {
      const nextInterval = payload.isPremium
        ? payload.premiumInterval || userData.premiumInterval || 'monthly'
        : null
      const premiumDurationDays = nextInterval === 'weekly' ? 7 : nextInterval === 'yearly' ? 365 : 30
      const nextExpiry = payload.isPremium
        ? new Date(Date.now() + premiumDurationDays * 24 * 60 * 60 * 1000)
        : null

      updates.isPremium = payload.isPremium
      updates.premiumSince = payload.isPremium ? userData.premiumSince || new Date() : null
      updates.premiumExpiry = nextExpiry
      updates.premiumInterval = nextInterval
      updates.subscriptionStatus = payload.isPremium ? 'manual' : null
    } else if ('premiumInterval' in payload && isPremiumInterval(payload.premiumInterval)) {
      updates.premiumInterval = payload.premiumInterval
    }

    await userRef.update(updates)

    return NextResponse.json({
      success: true,
      data: updates,
      error: null,
      meta: {},
    })
  } catch (error) {
    console.error('Error updating admin user:', error)

    const message = error instanceof Error ? error.message : 'Unable to update this user.'
    return NextResponse.json({ message }, { status: 500 })
  }
}
