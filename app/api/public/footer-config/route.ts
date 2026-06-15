import { NextResponse } from 'next/server'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { getEnabledCustomFooterPages, getPublicPageVisibilityPayload } from '@/lib/page-visibility'

type FooterPage = {
  id: string
  title: string
  slug: string
}

const defaultConfig = {
  companyName: 'CVOPTIMIZER',
  companyDescription: 'Optimize your CV and land your dream job.',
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

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const db = getFirebaseAdminDb()
    const [configSnapshot, pages, pageVisibility] = await Promise.all([
      db.collection('site_config').doc('footer').get(),
      getEnabledCustomFooterPages(),
      getPublicPageVisibilityPayload(),
    ])

    const configData = configSnapshot.exists ? configSnapshot.data() : null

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
