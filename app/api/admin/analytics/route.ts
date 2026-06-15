import { NextRequest, NextResponse } from 'next/server'

import { hasAdminAccess } from '@/lib/admin-access'
import { getFirebaseAdminAuth } from '@/lib/firebase-admin-server'
import { getSafeVisitorAnalyticsRange, getVisitorAnalytics } from '@/lib/google-analytics'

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
    return NextResponse.json({ message: 'Missing authorization token.' }, { status: 401 })
  }

  try {
    const decodedToken = await getFirebaseAdminAuth().verifyIdToken(token)
    const isAdmin = hasAdminAccess({
      claims: decodedToken,
      email: decodedToken.email,
    })

    if (!isAdmin) {
      return NextResponse.json({ message: 'Admin access is required.' }, { status: 403 })
    }

    return null
  } catch (error) {
    console.error('Error verifying admin analytics token:', error)
    return NextResponse.json({ message: 'Invalid or expired authorization token.' }, { status: 401 })
  }
}

export async function GET(request: NextRequest) {
  const authErrorResponse = await verifyAdminRequest(request)

  if (authErrorResponse) {
    return authErrorResponse
  }

  try {
    const analytics = await getVisitorAnalytics(
      getSafeVisitorAnalyticsRange(request.nextUrl.searchParams.get('range'))
    )
    return NextResponse.json(analytics)
  } catch (error) {
    console.error('Error fetching Google Analytics data:', error)

    const message =
      error instanceof Error ? error.message : 'Unable to fetch Google Analytics data'

    return NextResponse.json({
      configured: false,
      error: message,
      summary: null,
      dailyVisitors: [],
      topPages: [],
      trafficSources: [],
      trafficSourcesDaily: [],
    })
  }
}
