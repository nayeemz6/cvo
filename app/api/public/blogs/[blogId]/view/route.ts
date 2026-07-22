import { FieldValue } from 'firebase-admin/firestore'
import { NextRequest, NextResponse } from 'next/server'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

const BLOG_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const RECENT_VIEW_WINDOW_MS = 60_000
const recentViews = new Map<string, number>()

function getClientKey(request: NextRequest, blogId: string) {
  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const clientIp = forwardedFor || request.headers.get('x-real-ip') || 'unknown'
  const userAgent = request.headers.get('user-agent') || 'unknown'
  return `${blogId}:${clientIp}:${userAgent.slice(0, 120)}`
}

function isSameSiteRequest(request: NextRequest) {
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite === 'same-origin' || fetchSite === 'same-site') {
    return true
  }

  const origin = request.headers.get('origin')
  if (!origin) {
    return process.env.NODE_ENV !== 'production'
  }

  const allowedOrigins = new Set([
    'https://cvoptimizer.com',
    'https://www.cvoptimizer.com',
    process.env.NEXT_PUBLIC_SITE_URL,
  ].filter((value): value is string => Boolean(value)))

  return allowedOrigins.has(origin)
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ blogId: string }> }
) {
  const { blogId } = await params

  if (!BLOG_ID_PATTERN.test(blogId)) {
    return NextResponse.json({ message: 'Invalid blog identifier.' }, { status: 400 })
  }

  if (!isSameSiteRequest(request)) {
    return NextResponse.json({ message: 'Cross-site requests are not allowed.' }, { status: 403 })
  }

  const clientKey = getClientKey(request, blogId)
  const now = Date.now()
  const lastRecordedAt = recentViews.get(clientKey)

  if (lastRecordedAt && now - lastRecordedAt < RECENT_VIEW_WINDOW_MS) {
    return NextResponse.json({ success: true, recorded: false })
  }

  recentViews.set(clientKey, now)
  if (recentViews.size > 5_000) {
    for (const [key, recordedAt] of recentViews) {
      if (now - recordedAt > RECENT_VIEW_WINDOW_MS) {
        recentViews.delete(key)
      }
    }
  }

  try {
    await getFirebaseAdminDb().collection('blogs').doc(blogId).update({
      views: FieldValue.increment(1),
      lastViewedAt: FieldValue.serverTimestamp(),
    })

    return NextResponse.json({ success: true, recorded: true })
  } catch (error) {
    recentViews.delete(clientKey)
    console.error('Error recording blog view:', error)
    return NextResponse.json({ message: 'Unable to record blog view.' }, { status: 404 })
  }
}
