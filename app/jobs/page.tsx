import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'

import { JobsPageClient } from '@/components/jobs-page-client'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'
import { getJobsPageContent } from '@/lib/public-content'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Job Listings and Career Opportunities | CVOPTIMIZER',
  description: 'Browse the latest job opportunities, filter by location or type, and find your next role with CVOPTIMIZER.',
  alternates: { canonical: '/jobs' },
}

export default async function JobsPage() {
  if (!(await isBuiltInPageEnabled('jobs'))) {
    notFound()
  }

  const { jobs, filters, categoryGroups, meta } = await getJobsPageContent()

  return (
    <Suspense
      fallback={
        <main className="flex-1">
          <section className="border-b border-border bg-background py-12">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="h-12 w-72 animate-pulse rounded bg-muted" />
              <div className="mt-4 h-6 w-full max-w-2xl animate-pulse rounded bg-muted" />
            </div>
          </section>
          <section className="py-8">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="h-[640px] animate-pulse rounded-3xl border border-border bg-background" />
            </div>
          </section>
        </main>
      }
    >
      <JobsPageClient initialJobs={jobs} initialFilters={filters} initialCategoryGroups={categoryGroups} initialMeta={meta} />
    </Suspense>
  )
}
