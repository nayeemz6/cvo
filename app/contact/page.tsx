import { notFound } from 'next/navigation'

import { ContactPageClient } from '@/components/pages/contact-page-client'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'

export default async function ContactPage() {
  if (!(await isBuiltInPageEnabled('contact'))) {
    notFound()
  }

  return <ContactPageClient />
}
