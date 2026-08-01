import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SitePageContent } from '@/components/site-page-content'
import { getCustomPageBySlug } from '@/lib/page-visibility'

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
  const page = await getCustomPageBySlug('terms')

  if (!page || page.enabled === false) {
    notFound()
  }

  return (
    <SitePageContent
      page={page}
      fallbackTitle="Terms of Service"
      fallbackContent=""
      allowFallback={false}
    />
  )
}
