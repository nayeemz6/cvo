import { notFound } from 'next/navigation'

import { SitePageContent } from '@/components/site-page-content'
import { isCustomPageEnabled } from '@/lib/page-visibility'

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
