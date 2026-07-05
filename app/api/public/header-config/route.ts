import { NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { getPublicPageVisibilityPayload } from '@/lib/page-visibility'

const defaultHeaderConfig = {
  showNavigation: true,
  ctaButton: 'Get Started',
  ctaLink: '/cvoptimizer',
}

const getCachedHeaderConfig = unstable_cache(async () => {
  const snapshot = await getFirebaseAdminDb().collection('site_config').doc('header').get()
  return snapshot.exists ? snapshot.data() : null
}, ['public-header-config'], { revalidate: 60 })

export async function GET() {
  try {
    const [data, pageVisibility] = await Promise.all([
      getCachedHeaderConfig(),
      getPublicPageVisibilityPayload(),
    ])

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
