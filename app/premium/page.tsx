import type { Metadata } from 'next'

import PremiumPageClient from './premium-client'

export const metadata: Metadata = {
  title: 'CVOPTIMIZER Pro - Premium CV and ATS Tools',
  description:
    'Upgrade to CVOPTIMIZER Pro for premium CV optimization, ATS checking, CV building, cover letter tools, templates, and an ad-free experience.',
  alternates: {
    canonical: '/premium',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'CVOPTIMIZER Pro',
    description:
      'Unlock premium CV optimization, ATS checking, CV building, cover letter tools, templates, and an ad-free experience.',
    url: '/premium',
    type: 'website',
  },
}

export default function PremiumPage() {
  return <PremiumPageClient />
}
