'use client'

import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AdSlot } from '@/components/ads/ad-slot'
import Link from 'next/link'
import { MapPin, Briefcase, Clock } from 'lucide-react'
import { JobActions } from '@/components/jobs/job-actions'
import { PremiumBadge } from '@/components/premium/premium-badge'
import { usePremium } from '@/lib/premium-context'
import { normalizeCategoryId } from '@/lib/premium'
import type { PublicJob } from '@/lib/public-content'

export type Job = PublicJob

interface JobsListProps {
  jobs: Job[]
  searchTerm?: string
  selectedLocation?: string
  selectedType?: string
  selectedCategory?: string
  selectedSubcategory?: string
  itemsPerPage?: number
  currentPage?: number
  inlineAdSlotName?: string
  onTotalPagesChange?: (totalPages: number) => void
}

export function JobsList({
  jobs,
  inlineAdSlotName,
}: JobsListProps) {
  const { isLoading: premiumLoading } = usePremium()

  const getExcerpt = (description?: string) => {
    if (!description) {
      return 'No description available for this role yet.'
    }

    return description.length > 100 ? `${description.slice(0, 100)}...` : description
  }

  if (premiumLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-64 bg-muted rounded-lg animate-pulse" />
        ))}
      </div>
    )
  }

  const paginatedJobs = jobs
  const inlineInsertIndex =
    inlineAdSlotName && paginatedJobs.length > 0
      ? Math.min(2, paginatedJobs.length - 1)
      : -1

  if (jobs.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground text-lg">No jobs found. Try adjusting your search filters.</p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {paginatedJobs.flatMap((job, index) => {
        const jobTypeLabel =
          job.jobTypes && job.jobTypes.length > 0 ? job.jobTypes.join(', ') : job.type || 'Role'

        const categoryId = normalizeCategoryId(job.category)
        const items = [
          <Card key={job.id} className="p-6 hover:shadow-lg transition h-full flex flex-col">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex-1">
                <Link href={`/jobs/${job.slug}`} className="block">
                  <h3 className="mb-1 text-lg font-semibold text-foreground hover:text-primary">{job.title}</h3>
                </Link>
                <p className="text-sm text-muted-foreground">{job.company}</p>
              </div>
              <JobActions jobId={job.id} slug={job.slug} title={job.title} className="shrink-0" />
            </div>

            <div className="mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{job.category || 'General'}</Badge>
                <PremiumBadge categoryId={categoryId} isPremium={job.access?.isPremium} />
                {(job.subcategories || []).slice(0, 2).map((subcategory) => (
                  <Badge key={subcategory} variant="outline">
                    {subcategory}
                  </Badge>
                ))}
              </div>
            </div>

            <p className="mb-4 flex-1 text-sm text-muted-foreground">{getExcerpt(job.description)}</p>

            <div className="mb-4 space-y-2 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="w-4 h-4" />
                <span>{job.location}</span>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Briefcase className="w-4 h-4" />
                <span>{jobTypeLabel}</span>
              </div>
              <div className="flex items-center gap-2 font-semibold text-primary">
                <Clock className="w-4 h-4" />
                <span>{job.salary || 'Salary not listed'}</span>
              </div>
            </div>

            <Button size="sm" className="w-full" variant="outline" asChild>
              <Link href={`/jobs/${job.slug}`}>View Details</Link>
            </Button>
          </Card>,
        ]

        if (inlineAdSlotName && index === inlineInsertIndex) {
          items.push(
            <div key={`${inlineAdSlotName}-inline`} className="md:col-span-3 flex justify-center">
              <AdSlot slotName={inlineAdSlotName} />
            </div>
          )
        }

        return items
      })}
    </div>
  )
}
