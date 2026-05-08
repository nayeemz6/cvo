import type { Metadata } from 'next'

import CVOptimizerPageClient from './cvoptimizer-client'

export const metadata: Metadata = {
  title: 'CV Optimizer - AI CV Builder, Resume Rewriter and Cover Letter Tool | CVOPTIMIZER',
  description:
    'Optimize your CV for a target job, build a professional CV from scratch, and generate tailored cover letters with CVOPTIMIZER.',
  alternates: {
    canonical: '/cvoptimizer',
  },
  openGraph: {
    title: 'CV Optimizer - AI CV Builder and Resume Rewriter',
    description:
      'Improve your CV for a target role, review AI rewrite suggestions, build a new CV, and create cover letters in one workspace.',
    url: '/cvoptimizer',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CV Optimizer - AI CV Builder and Resume Rewriter',
    description:
      'Improve your CV for a target role, review AI rewrite suggestions, build a new CV, and create cover letters in one workspace.',
  },
}

export default function CVOptimizerPage() {
  return <CVOptimizerPageClient />
}
