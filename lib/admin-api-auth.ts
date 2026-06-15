import { NextRequest, NextResponse } from 'next/server'

import { hasAdminAccess } from '@/lib/admin-access'
import { getFirebaseAdminAuth } from '@/lib/firebase-admin-server'

function getBearerToken(request: NextRequest) {
  const authorizationHeader = request.headers.get('authorization')

  if (!authorizationHeader?.startsWith('Bearer ')) {
    return null
  }

  return authorizationHeader.slice('Bearer '.length).trim()
}

export async function verifyAdminApiRequest(request: NextRequest) {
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
    console.error('Error verifying admin API token:', error)
    return {
      error: NextResponse.json({ message: 'Invalid or expired authorization token.' }, { status: 401 }),
      decodedToken: null,
    }
  }
}
