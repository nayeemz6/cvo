import { NextResponse } from 'next/server'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { getPublicPageVisibilityPayload } from '@/lib/page-visibility'

const defaultHeaderConfig = {
  showNavigation: true,
  ctaButton: 'Get Started',
  ctaLink: '/cvoptimizer',
}

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const db = getFirebaseAdminDb()
    const [snapshot, pageVisibility] = await Promise.all([
      db.collection('site_config').doc('header').get(),
      getPublicPageVisibilityPayload(),
    ])
    const data = snapshot.exists ? snapshot.data() : null

    return NextResponse.json({
      ...defaultHeaderConfig,
      ...(data || {}),
      builtIn: pageVisibility.builtIn,
    })
  } catch (error) {
    console.error('Error fetching public header config:', error)

    return NextResponse.json({
      ...defaultHeaderConfig,
      builtIn: {},
    })
  }
}
