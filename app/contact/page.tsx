import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ContactPageClient } from '@/components/pages/contact-page-client'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'

export const metadata: Metadata = {
  title: 'Contact CVOPTIMIZER - Support and Career Tool Help',
  description:
    'Contact CVOPTIMIZER for help with CV optimization, ATS checker results, account access, premium features, or general support questions.',
  alternates: {
    canonical: '/contact',
  },
  openGraph: {
    title: 'Contact CVOPTIMIZER',
    description:
      'Get help with CVOPTIMIZER tools, account access, premium features, and support questions.',
    url: '/contact',
    type: 'website',
  },
}

export default async function ContactPage() {
  if (!(await isBuiltInPageEnabled('contact'))) {
    notFound()
  }

  return <ContactPageClient />
}
