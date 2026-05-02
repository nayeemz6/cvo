import { notFound } from 'next/navigation'

import { SitePageContent } from '@/components/site-page-content'
import { isCustomPageEnabled } from '@/lib/page-visibility'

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
