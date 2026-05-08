import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SitePageContent } from '@/components/site-page-content'
import { isCustomPageEnabled } from '@/lib/page-visibility'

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
  if (!(await isCustomPageEnabled('privacy'))) {
    notFound()
  }

  return (
    <SitePageContent
      slug="privacy"
      fallbackTitle="Privacy Policy"
      fallbackContent=""
      allowFallback={false}
    />
  )
}
