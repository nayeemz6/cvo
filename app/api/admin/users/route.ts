import { NextRequest, NextResponse } from 'next/server'

import { hasAdminAccess, isProtectedAdminAccount } from '@/lib/admin-access'
import { getFirebaseAdminAuth, getFirebaseAdminDb } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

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
    console.error('Error verifying admin user list token:', error)
    return {
      error: NextResponse.json({ message: 'Invalid or expired authorization token.' }, { status: 401 }),
      decodedToken: null,
    }
  }
}

export async function GET(request: NextRequest) {
  const authResult = await verifyAdminRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  try {
    const snapshot = await getFirebaseAdminDb().collection('users').get()
    const users = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        return {
          ...data,
          id: doc.id,
        }
      })
      .filter((user: Record<string, unknown>) =>
        !isProtectedAdminAccount(typeof user.email === 'string' ? user.email : null)
      )

    return NextResponse.json({
      success: true,
      data: users,
      error: null,
      meta: {
        total: users.length,
      },
    })
  } catch (error) {
    console.error('Error loading admin users:', error)
    const message = error instanceof Error ? error.message : 'Unable to load users.'
    return NextResponse.json({ message }, { status: 500 })
  }
}
