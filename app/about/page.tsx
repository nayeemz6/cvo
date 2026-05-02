import { notFound } from 'next/navigation'

import { AboutPageClient } from '@/components/pages/about-page-client'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'

export default async function AboutPage() {
  if (!(await isBuiltInPageEnabled('about'))) {
    notFound()
  }

  return <AboutPageClient />
}
