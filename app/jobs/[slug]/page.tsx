import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { collection, getDocs, query } from 'firebase/firestore'
import { Check, Clock, MapPin, Star } from 'lucide-react'
import { db } from '@/lib/firebase'
import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { AdSlot } from '@/components/ads/ad-slot'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { JobActions } from '@/components/jobs/job-actions'
import { ApplyJobButton } from '@/components/jobs/apply-job-button'
import { PremiumJobLinkCard } from '@/components/jobs/premium-job-link-card'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'
import { PremiumBadge } from '@/components/premium/premium-badge'
import { PremiumGate } from '@/components/premium/premium-gate'
import { normalizeCategoryId } from '@/lib/premium'
import { getJobDetailContent } from '@/lib/public-content'
import { siteConfig } from '@/lib/seo'

interface JobPost {
  id: string
  title: string
  company: string
  location: string
  category?: string
  subcategories?: string[]
  jobTypes?: string[]
  jobType?: string
  type?: string
  salary?: string
  description?: string
  requirements?: string[]
  benefits?: string[]
  experience?: string
  applyUrl?: string
  slug: string
  createdAt?: any
  updatedAt?: any
  access?: {
    group: 'premium' | 'free'
    isPremium: boolean
  }
}

const formatDate = (timestamp: any) => {
  if (!timestamp) return ''
  const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp)
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const toIsoDate = (timestamp: any) => {
  if (!timestamp) return undefined
  const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  let job: JobPost | null = null
  try {
    const result = await getJobDetailContent(slug)
    job = result.job as JobPost
  } catch {
    job = null
  }

  if (!job) {
    return {
      title: 'Job Not Found | CVOPTIMIZER',
      robots: { index: false, follow: false },
    }
  }

  const title = `${job.title} at ${job.company} | CVOPTIMIZER Jobs`
  const description =
    job.description?.replace(/\s+/g, ' ').slice(0, 155) ||
    `Apply for ${job.title} at ${job.company} in ${job.location}.`
  const canonical = `${siteConfig.url}/jobs/${job.slug}`

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      type: 'website',
      url: canonical,
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  }
}

export default async function JobDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!(await isBuiltInPageEnabled('jobs'))) {
    notFound()
  }

  const { slug } = await params
  let job: JobPost | null = null

  let relatedJobs: JobPost[] = []
  let subcategoryRelatedJobs: JobPost[] = []
  let widgetState: Record<string, boolean> = {
    'job-detail-related-category': true,
    'job-detail-related-subcategories': true,
  }

  try {
    const result = await getJobDetailContent(slug)
    job = result.job as JobPost
    relatedJobs = result.relatedJobs as JobPost[]
    subcategoryRelatedJobs = result.subcategoryRelatedJobs as JobPost[]

    const widgetSnapshot = await getDocs(query(collection(db, 'layout_widgets')))
    widgetSnapshot.forEach((widgetDoc) => {
      const widgetData = widgetDoc.data() as { active?: boolean }
      if (widgetDoc.id in widgetState) {
        widgetState[widgetDoc.id] = widgetData.active ?? true
      }
    })
  } catch {
    job = null
  }

  const jobTypeLabel =
    job?.jobTypes && job.jobTypes.length > 0 ? job.jobTypes.join(', ') : job?.jobType || job?.type || 'Full-time'
  const categoryId = normalizeCategoryId(job?.category)
  const jobUrl = `${siteConfig.url}/jobs/${slug}`
  const jobJsonLd =
    job && ({
      '@context': 'https://schema.org',
      '@type': 'JobPosting',
      title: job.title,
      description: job.description || `Apply for ${job.title} at ${job.company}.`,
      datePosted: toIsoDate(job.createdAt),
      employmentType: job.jobTypes && job.jobTypes.length > 0 ? job.jobTypes : [jobTypeLabel],
      hiringOrganization: {
        '@type': 'Organization',
        name: job.company,
      },
      jobLocation: {
        '@type': 'Place',
        address: {
          '@type': 'PostalAddress',
          addressLocality: job.location,
        },
      },
      applicantLocationRequirements: {
        '@type': 'Country',
        name: 'United Kingdom',
      },
      baseSalary: job.salary
        ? {
            '@type': 'MonetaryAmount',
            currency: 'GBP',
            value: {
              '@type': 'QuantitativeValue',
              value: job.salary,
              unitText: 'YEAR',
            },
          }
        : undefined,
      directApply: Boolean(job.applyUrl),
      url: jobUrl,
      industry: job.category,
      experienceRequirements: job.experience,
      skills: [...(job.subcategories || [])],
    })
  const breadcrumbJsonLd =
    job && ({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: siteConfig.url,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Jobs',
          item: `${siteConfig.url}/jobs`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: job.title,
          item: jobUrl,
        },
      ],
    })

  return (
    <>
      {job && (
        <>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(jobJsonLd) }}
          />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
          />
        </>
      )}
      <HeaderDynamic />

      <main className="flex-1">
        <section className="bg-background border-b border-border py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            {job ? (
              <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <h1 className="mb-2 font-serif text-3xl font-bold text-foreground sm:text-4xl">{job.title}</h1>
                  <p className="mb-4 text-lg font-semibold text-foreground sm:text-xl">{job.company}</p>

                  <div className="mb-6 flex flex-wrap gap-2 sm:gap-3">
                    <Badge className="bg-primary/10 text-primary border-primary/20">
                      {jobTypeLabel}
                    </Badge>
                    {job.category && (
                      <>
                        <Badge variant="outline" asChild>
                          <Link href={`/jobs?category=${encodeURIComponent(categoryId)}`}>{job.category}</Link>
                        </Badge>
                        <PremiumBadge categoryId={categoryId} isPremium={job.access?.isPremium} />
                      </>
                    )}
                    {job.salary && <Badge variant="outline">{job.salary}</Badge>}
                  </div>

                  <div className="flex flex-wrap gap-4 text-sm text-muted-foreground sm:gap-6 sm:text-base">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4" />
                      {job.location}
                    </div>
                    {job.createdAt && (
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4" />
                        Posted {formatDate(job.createdAt)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row md:w-auto md:flex-col">
                  <JobActions
                    jobId={job.id}
                    slug={job.slug}
                    title={job.title}
                  />
                  <ApplyJobButton applyUrl={job.applyUrl} category={job.category} isPremium={job.access?.isPremium} className="w-full sm:w-auto" size="lg" />
                </div>
              </div>
            ) : (
              <>
                <h1 className="font-serif text-4xl font-bold text-foreground mb-4">Job not found</h1>
                <p className="text-muted-foreground">
                  The job you are looking for is unavailable or may have been removed.
                </p>
              </>
            )}
          </div>
        </section>

        <section className="bg-muted py-4 border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="job-detail-top" />
          </div>
        </section>

        <section className="py-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            {job ? (
              <PremiumGate categoryId={job.category} isPremium={job.access?.isPremium} showPreview={true}>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-2 space-y-8">
                    <Card className="p-6 sm:p-8">
                      <h2 className="font-serif text-2xl font-bold text-foreground mb-4">Job Details</h2>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">Company</p>
                          <p className="text-foreground font-semibold">{job.company}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">Location</p>
                          <p className="text-foreground font-semibold">{job.location}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">Employment Type</p>
                          <p className="text-foreground font-semibold">{jobTypeLabel}</p>
                        </div>
                        {job.category && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Category</p>
                            <div className="flex items-center gap-2">
                              <Link
                                href={`/jobs?category=${encodeURIComponent(categoryId)}`}
                                className="font-semibold text-foreground hover:text-primary"
                              >
                                {job.category}
                              </Link>
                              <PremiumBadge categoryId={categoryId} isPremium={job.access?.isPremium} />
                            </div>
                          </div>
                        )}
                        {job.experience && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Experience</p>
                            <p className="text-foreground font-semibold">{job.experience}</p>
                          </div>
                        )}
                        {job.salary && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Salary Range</p>
                            <p className="text-foreground font-semibold">{job.salary}</p>
                          </div>
                        )}
                      </div>

                    </Card>

                    <Card className="p-6 sm:p-8">
                      <h2 className="font-serif text-2xl font-bold text-foreground mb-4">About the Role</h2>
                      <article className="prose prose-sm max-w-none text-foreground whitespace-pre-wrap">
                        {job.description || 'No description available for this role yet.'}
                      </article>
                    </Card>

                    {job.requirements && job.requirements.length > 0 && (
                      <Card className="p-6 sm:p-8">
                        <h2 className="font-serif text-2xl font-bold text-foreground mb-4">
                          What We&apos;re Looking For
                        </h2>
                        <ul className="space-y-3">
                          {job.requirements.map((requirement, index) => (
                            <li key={`${requirement}-${index}`} className="flex items-start gap-3">
                              <div className="w-5 h-5 bg-primary text-white rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                                <Check className="w-3 h-3" />
                              </div>
                              <span className="text-foreground">{requirement}</span>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}

                    {job.benefits && job.benefits.length > 0 && (
                      <Card className="p-6 sm:p-8">
                        <h2 className="font-serif text-2xl font-bold text-foreground mb-4">
                          What We Offer
                        </h2>
                        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {job.benefits.map((benefit, index) => (
                            <li key={`${benefit}-${index}`} className="flex items-start gap-3">
                              <div className="w-5 h-5 bg-primary/10 text-primary rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                                <Star className="w-3 h-3" />
                              </div>
                              <span className="text-foreground">{benefit}</span>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}
                  </div>

                  <aside className="space-y-6 lg:self-start">
                    {widgetState['job-detail-related-category'] && (
                      <Card className="p-6">
                        <h3 className="font-serif font-bold text-foreground mb-4">Related by Category</h3>
                        {relatedJobs.length > 0 ? (
                          <div className="space-y-3">
                            {relatedJobs.map((relatedJob) => (
                              <PremiumJobLinkCard
                                key={relatedJob.id}
                                title={relatedJob.title}
                                company={relatedJob.company}
                                slug={relatedJob.slug}
                                category={relatedJob.category}
                                isPremium={relatedJob.access?.isPremium}
                              />
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            No category-based matches yet for this job.
                          </p>
                        )}
                      </Card>
                    )}

                    <Card className="p-6">
                      <h3 className="font-serif font-bold text-foreground mb-4">Ready to Apply?</h3>
                      <ApplyJobButton className="mb-3 w-full" applyUrl={job.applyUrl} category={job.category} isPremium={job.access?.isPremium} size="lg" />
                      <p className="text-xs text-muted-foreground text-center">
                        Optimize your CV before applying to increase your chances.
                      </p>
                      <Button variant="outline" className="w-full mt-3" asChild>
                        <Link href="/cvoptimizer">Go to CV Optimizer</Link>
                      </Button>
                    </Card>

                    <AdSlot slotName="job-detail-sidebar" />

                    {widgetState['job-detail-related-subcategories'] && (
                        <Card className="p-6">
                          <h3 className="font-serif font-bold text-foreground mb-4">
                            Related by Subcategories
                          </h3>

                          {job.subcategories && job.subcategories.length > 0 ? (
                            <div className="mb-4 flex flex-wrap gap-2">
                              {job.subcategories.map((subcategory) => (
                                <Badge key={subcategory} variant="outline" asChild>
                                  <Link href={`/jobs?search=${encodeURIComponent(subcategory)}`}>
                                    {subcategory}
                                  </Link>
                                </Badge>
                              ))}
                            </div>
                          ) : null}

                          {subcategoryRelatedJobs.length > 0 ? (
                            <div className="space-y-3">
                              {subcategoryRelatedJobs.map((relatedJob) => (
                                <PremiumJobLinkCard
                                  key={relatedJob.id}
                                  title={relatedJob.title}
                                  company={relatedJob.company}
                                  slug={relatedJob.slug}
                                  category={relatedJob.category}
                                  isPremium={relatedJob.access?.isPremium}
                                  subtitle={(relatedJob.subcategories || []).slice(0, 2).join(', ') || relatedJob.company}
                                />
                              ))}
                            </div>
                          ) : null}
                        </Card>
                      )}
                  </aside>
                </div>
              </PremiumGate>
            ) : (
              <div className="py-8">
                <Button asChild variant="outline">
                  <Link href="/jobs">Back to Jobs</Link>
                </Button>
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}
