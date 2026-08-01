import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SitePageContent } from '@/components/site-page-content'
import { getCustomPageBySlug } from '@/lib/page-visibility'

export const metadata: Metadata = {
  title: 'Privacy Policy | CVOPTIMIZER',
  description:
    'Read the CVOPTIMIZER privacy policy to understand how we handle account data, CV content, uploaded files, analytics, and service information.',
  alternates: {
    canonical: '/privacy',
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default async function PrivacyPage() {
  const page = await getCustomPageBySlug('privacy')

  if (!page || page.enabled === false) {
    notFound()
  }

  return (
    <SitePageContent
      page={page}
      fallbackTitle="Privacy Policy"
      fallbackContent=""
      allowFallback={false}
    />
  )
}
