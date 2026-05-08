import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SitePageContent } from '@/components/site-page-content'
import { isCustomPageEnabled } from '@/lib/page-visibility'

export const metadata: Metadata = {
  title: 'Terms of Service | CVOPTIMIZER',
  description:
    'Review the CVOPTIMIZER terms of service for using our CV optimizer, ATS checker, CV builder, cover letter, job search, and premium features.',
  alternates: {
    canonical: '/terms',
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default async function TermsPage() {
  if (!(await isCustomPageEnabled('terms'))) {
    notFound()
  }

  return (
    <SitePageContent
      slug="terms"
      fallbackTitle="Terms of Service"
      fallbackContent=""
      allowFallback={false}
    />
  )
}
