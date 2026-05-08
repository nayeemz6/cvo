import type { Metadata } from 'next'

import ATSCheckerClient from './ats-checker-client'

export const metadata: Metadata = {
  title: 'ATS Checker - Resume Score, Keyword Gaps and Match Report | CVOPTIMIZER',
  description:
    'Check your CV against a job description, see your ATS score, find missing keywords, and get priority fixes before applying.',
  alternates: {
    canonical: '/ats-checker',
  },
  openGraph: {
    title: 'ATS Checker - Resume Score and Keyword Gap Report',
    description:
      'Upload or select a saved CV, compare it with a target job description, and review ATS score, keyword evidence, and priority actions.',
    url: '/ats-checker',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ATS Checker - Resume Score and Keyword Gap Report',
    description:
      'Upload or select a saved CV, compare it with a target job description, and review ATS score, keyword evidence, and priority actions.',
  },
}

export default function ATSCheckerPage() {
  return <ATSCheckerClient />
}
