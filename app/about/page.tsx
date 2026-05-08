import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AboutPageClient } from '@/components/pages/about-page-client'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'

export const metadata: Metadata = {
  title: 'About CVOPTIMIZER - AI Career Tools for Better Job Applications',
  description:
    'Learn about CVOPTIMIZER, the AI-powered career platform for CV optimization, ATS checking, CV building, cover letters, and job search support.',
  alternates: {
    canonical: '/about',
  },
  openGraph: {
    title: 'About CVOPTIMIZER',
    description:
      'Learn about CVOPTIMIZER and how our AI career tools help job seekers improve CVs, check ATS fit, and apply with more confidence.',
    url: '/about',
    type: 'website',
  },
}

export default async function AboutPage() {
  if (!(await isBuiltInPageEnabled('about'))) {
    notFound()
  }

  return <AboutPageClient />
}
