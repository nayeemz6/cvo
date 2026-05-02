'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { MapPin, Clock } from 'lucide-react'
import { JobActions } from '@/components/jobs/job-actions'
import { PremiumBadge } from '@/components/premium/premium-badge'
import { usePremium } from '@/lib/premium-context'
import { isPremiumCategory } from '@/lib/premium'
import type { PublicJob } from '@/lib/public-content'

type Job = PublicJob

interface JobsData {
  heading: string
  subheading: string
  viewAllText: string
  viewAllLink: string
}

export function LatestJobs({ data, jobs }: { data: JobsData; jobs: Job[] }) {
  const { canAccessCategory, premiumEnabled, premiumSettings } = usePremium()
  const getTimeAgo = (timestamp: any) => {
    if (!timestamp) return 'Recently'
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp)
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    const days = Math.floor(diff / (1000 * 60 * 60 * 24))

    if (days === 0) return 'Today'
    if (days === 1) return 'Yesterday'
    if (days < 7) return `${days} days ago`
    if (days < 30) return `${Math.floor(days / 7)} weeks ago`
    return `${Math.floor(days / 30)} months ago`
  }

  const visibleJobs = jobs.filter((job) => {
    if (!premiumEnabled) return true
    if (!isPremiumCategory(job.category || '', premiumSettings)) return true
    return canAccessCategory(job.category || '')
  })

  return (
    <section className="py-20 md:py-32 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-16 space-y-4">
          <h2 className="font-serif text-4xl md:text-5xl font-bold text-foreground">
            {data.heading}
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            {data.subheading}
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8 mb-12">
          {visibleJobs.map((job) => {
            const jobTypeLabel =
              job.jobTypes && job.jobTypes.length > 0 ? job.jobTypes.join(', ') : job.type || 'Role'

            return (
              <div key={job.id} className="h-full rounded-lg border border-border bg-card p-6 transition-all hover:border-primary/50 hover:shadow-lg">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <Link href={`/jobs/${job.slug}`} className="flex-1">
                    <h3 className="line-clamp-2 font-serif text-xl font-bold text-foreground hover:text-primary">
                      {job.title}
                    </h3>
                  </Link>
                  <JobActions jobId={job.id} slug={job.slug} title={job.title} className="shrink-0" />
                </div>

                <div className="mb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex whitespace-nowrap rounded bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                      {jobTypeLabel}
                    </div>
                    <PremiumBadge categoryId={job.category} />
                  </div>
                </div>

                <p className="mb-4 font-medium text-muted-foreground">{job.company}</p>

                <div className="mb-6 space-y-2 border-b border-border pb-6">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPin className="w-4 h-4" />
                    {job.location}
                  </div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="w-4 h-4" />
                    {getTimeAgo(job.createdAt)}
                  </div>
                </div>

                <Button className="w-full bg-primary text-white hover:bg-primary/90" asChild>
                  <Link href={`/jobs/${job.slug}`}>View Position</Link>
                </Button>
              </div>
            )
          })}
        </div>

        <div className="text-center">
          <Link href={data.viewAllLink}>
            <Button size="lg" variant="outline">
              {data.viewAllText}
            </Button>
          </Link>
        </div>
      </div>
    </section>
  )
}
