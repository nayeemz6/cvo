import { NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { getEnabledCustomFooterPages, getPublicPageVisibilityPayload } from '@/lib/page-visibility'

type FooterPage = {
  id: string
  title: string
  slug: string
}

const defaultConfig = {
  companyName: 'CVOPTIMIZER',
  companyDescription: 'Tools for CV optimization, ATS checks, CV building, and tailored cover letters.',
  copyrightYear: new Date().getFullYear(),
  poweredByName: '',
  poweredByUrl: '',
  footerPageIds: [],
  productLinks: [],
  socialLinks: {
    twitter: '#',
    linkedin: '#',
    facebook: '#',
    instagram: '#',
  },
}

const getCachedFooterConfig = unstable_cache(async () => {
  const snapshot = await getFirebaseAdminDb().collection('site_config').doc('footer').get()
  return snapshot.exists ? snapshot.data() : null
}, ['public-footer-config'], { revalidate: 60 })

export async function GET() {
  try {
    const [configData, pages, pageVisibility] = await Promise.all([
      getCachedFooterConfig(),
      getEnabledCustomFooterPages(),
      getPublicPageVisibilityPayload(),
    ])

    return NextResponse.json({
      config: {
        ...defaultConfig,
        ...(configData || {}),
        socialLinks: {
          ...defaultConfig.socialLinks,
          ...((configData?.socialLinks as Record<string, string> | undefined) || {}),
        },
        footerPageIds: Array.isArray(configData?.footerPageIds)
          ? configData?.footerPageIds
          : defaultConfig.footerPageIds,
      },
      pages: pages as FooterPage[],
      builtIn: pageVisibility.builtIn,
    })
  } catch (error) {
    console.error('Error fetching public footer config:', error)

    return NextResponse.json({
      config: defaultConfig,
      pages: [],
      builtIn: {},
    })
  }
}
