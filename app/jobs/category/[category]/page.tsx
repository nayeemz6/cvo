import Link from 'next/link'
import { notFound } from 'next/navigation'

import { AdSlot } from '@/components/ads/ad-slot'
import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { JobsList } from '@/components/jobs-list'
import { PremiumBadge } from '@/components/premium/premium-badge'
import { SiteFAQSection } from '@/components/site-faq-section'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'
import { normalizeCategoryId } from '@/lib/premium'
import { getJobsByCategoryContent } from '@/lib/public-content'

export const revalidate = 300

function formatCategoryLabel(value: string) {
  return value
    .split('-')
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ')
}

export default async function JobsCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  if (!(await isBuiltInPageEnabled('jobs'))) {
    notFound()
  }

  const { category: rawCategory } = await params
  const category = normalizeCategoryId(rawCategory)
  const label = formatCategoryLabel(category)
  const { jobs, categoryGroups } = await getJobsByCategoryContent(category)
  const isPremium = categoryGroups[category] === 'premium'

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Button variant="outline" asChild>
                <Link href="/jobs">Back to Jobs</Link>
              </Button>
              <PremiumBadge categoryId={category} isPremium={isPremium} />
            </div>
            <h1 className="mb-2 font-serif text-4xl font-bold text-foreground">{label} Jobs</h1>
            <p className="text-lg text-muted-foreground">
              Browse roles in the {label.toLowerCase()} category.
            </p>
          </div>
        </section>

        <section className="border-b border-border bg-muted py-4">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="jobs-top" />
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Card className="p-6">
              <JobsList
                jobs={jobs}
                inlineAdSlotName="jobs-inline"
              />
            </Card>
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}
