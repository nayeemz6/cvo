import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { JOBS_CATEGORY_GROUPS, buildManualJobFilters, filterManualJobs, mapManualJobRecord, sortManualJobs, type ManualJob } from '@/lib/manual-jobs'

type CategoryGroup = 'premium' | 'free'

export interface HomepageConfig {
  hero: {
    badge: string
    headline: string
    subheadline: string
    trustLine?: string
    proofPoints?: string[]
    steps?: Array<{
      number: string
      title: string
      description: string
    }>
    primaryBtnText: string
    primaryBtnLink: string
    secondaryBtnText: string
    secondaryBtnLink: string
    visible: boolean
  }
  stats: {
    visible: boolean
    items: Array<{ value: string; label: string }>
  }
  features: {
    visible: boolean
    heading: string
    subheading: string
    items: Array<{
      icon: string
      title: string
      description: string
      link: string
      linkText: string
    }>
  }
  atsAnalysis: {
    visible: boolean
    heading: string
    buttonText: string
    buttonLink: string
    items: Array<{
      icon: string
      title: string
      description: string
    }>
  }
  howItWorks: {
    visible: boolean
    heading: string
    subheading: string
    steps: Array<{
      number: string
      title: string
      description: string
    }>
  }
  testimonials: {
    visible: boolean
    heading: string
    subheading: string
    items: Array<{
      id: string
      order: number
      initials: string
      name: string
      role: string
      review: string
      rating: number
    }>
  }
  blogs: {
    visible: boolean
    heading: string
    subheading: string
    viewAllText: string
    viewAllLink: string
  }
  jobs: {
    visible: boolean
    heading: string
    subheading: string
    viewAllText: string
    viewAllLink: string
  }
  appDownload: {
    visible: boolean
    heading: string
    subheading: string
    playStoreEnabled: boolean
    playStoreLink: string
    appStoreEnabled: boolean
    appStoreLink: string
  }
  cta: {
    visible: boolean
    heading: string
    subheading: string
    primaryBtnText: string
    primaryBtnLink: string
    secondaryBtnText: string
    secondaryBtnLink: string
    backgroundColor: string
  }
}

export interface HomepageBlog {
  id: string
  title: string
  content: string
  category: string
  createdAt: unknown
  slug: string
  featuredImage?: string
  image?: string
  excerpt?: string
}

export type PublicJob = ManualJob

export interface PublicBlogPost {
  id: string
  title: string
  slug: string
  excerptLabel?: string
  excerpt?: string
  content?: string
  author?: string
  category?: string
  tags?: string[]
  createdAt?: unknown
  updatedAt?: unknown
  featuredImage?: string
  featuredImageAlt?: string
  featuredImageCaption?: string
  image?: string
  metaTitle?: string
  metaDescription?: string
  status?: 'draft' | 'published'
}

function serializeDateValue(value: unknown) {
  if (!value) {
    return null
  }

  if (typeof value === 'string' || typeof value === 'number') {
    return value
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof value.toDate === 'function') {
    const date = value.toDate()
    return date instanceof Date ? date.toISOString() : null
  }

  return null
}

function isPublicBlogRecord(blogData: Record<string, unknown>) {
  return blogData.status !== 'draft'
}

export async function getHomepageContent(defaultConfig: HomepageConfig) {
  const db = getFirebaseAdminDb()

  let config = defaultConfig
  let blogs: HomepageBlog[] = []
  let jobs: PublicJob[] = []

  try {
    const homepageDoc = await db.collection('site_config').doc('homepage').get()

    if (homepageDoc.exists) {
      config = mergeHomepageConfig(defaultConfig, homepageDoc.data() as Partial<HomepageConfig>)
    }
  } catch (error) {
    console.error('Error fetching homepage config:', error)
  }

  if (config.hero.badge === 'AI-Powered CV Optimization' || config.hero.badge === 'CVOPTIMIZER') {
    config.hero.badge = 'AI CV Optimizer'
  }

  if (
    config.hero.headline === 'Land Your Dream Job with a Perfect CV' ||
    config.hero.headline === 'Optimize Your CV for the Job You Want'
  ) {
    config.hero.headline = 'Get a Smart CV Review in 3 Steps'
  }

  if (
    config.hero.subheadline?.includes('Optimize your CV with AI') ||
    config.hero.subheadline?.includes('Build a stronger CV, improve your ATS compatibility')
  ) {
    config.hero.subheadline =
      'Upload your CV, paste a job description, and get an ATS match report with editable AI rewrites you can apply before downloading a polished PDF.'
  }

  if (!config.hero.trustLine) {
    config.hero.trustLine = 'Free daily tools - No card required - Private CV analysis'
  }

  if (!Array.isArray(config.hero.proofPoints) || config.hero.proofPoints.length === 0) {
    config.hero.proofPoints = ['ATS match score', 'Keyword gaps', 'Editable AI rewrites', 'PDF export']
  }

  if (!Array.isArray(config.hero.steps) || config.hero.steps.length === 0) {
    config.hero.steps = [
      {
        number: '1',
        title: 'Upload your CV',
        description: 'Choose your current CV or upload a file for a quick review before you apply.',
      },
      {
        number: '2',
        title: 'Get your ATS score',
        description: 'See keyword gaps, match quality, formatting risks, and the strongest areas to improve.',
      },
      {
        number: '3',
        title: 'Improve your CV with confidence',
        description: 'Apply editable AI rewrites, review the final version, and download a polished PDF.',
      },
    ]
  }

  if (config.stats.items.some((item) => item.label === 'ATS Pass Rate')) {
    config.stats.items = [
      { value: 'ATS', label: 'Match Analysis' },
      { value: 'AI', label: 'Editable Rewrites' },
      { value: 'PDF', label: 'Export Ready' },
      { value: 'Free', label: 'Daily Tools' },
    ]
  }

  if (
    config.atsAnalysis.heading === 'How CVOPTIMIZER Analyses Your CV with ATS Checker' ||
    config.atsAnalysis.items.some((item) => item.title === 'ATS compatibility')
  ) {
    config.atsAnalysis.heading = 'How CVOPTIMIZER Reviews Your CV Against a Job Description'
    config.atsAnalysis.items = [
      {
        icon: 'Bot',
        title: 'ATS match score',
        description:
          'See an estimated ATS score and overall match score based on your CV content and the job description you paste.',
      },
      {
        icon: 'Gem',
        title: 'Editable AI rewrites',
        description:
          'Generate grounded rewrite candidates, edit them inline, accept the strongest ones, and apply them to your final CV.',
      },
      {
        icon: 'Puzzle',
        title: 'Keyword gaps',
        description:
          'Compare your CV with the role requirements and identify missing skills, tools, frameworks, and job-specific terms.',
      },
      {
        icon: 'CheckSquare',
        title: 'Parsed CV review',
        description:
          'Review the parsed CV sections, parser confidence, and low-confidence areas before using the generated result.',
      },
      {
        icon: 'ThumbsUp',
        title: 'Evidence-based suggestions',
        description:
          'Get high-priority fixes and quick wins based on matched, partially matched, and missing job requirements.',
      },
      {
        icon: 'PhoneCall',
        title: 'Export-ready CV',
        description:
          'Preview the optimized CV, switch templates, and download a polished PDF when the result looks right.',
      },
    ]
  }

  try {
    const blogsSnap = await db.collection('blogs').orderBy('createdAt', 'desc').limit(12).get()

    blogs = blogsSnap.docs.filter((doc) => isPublicBlogRecord(doc.data() as Record<string, unknown>)).map((doc) => {
      const blogData = doc.data() as Record<string, unknown>

      return {
        id: doc.id,
        title: (blogData.title as string) || 'Untitled',
        content: (blogData.content as string) || (blogData.excerpt as string) || '',
        category: (blogData.category as string) || 'Career',
        createdAt: serializeDateValue(blogData.createdAt),
        slug: (blogData.slug as string) || doc.id,
        featuredImage: typeof blogData.featuredImage === 'string' ? blogData.featuredImage : undefined,
        image: typeof blogData.image === 'string' ? blogData.image : undefined,
        excerpt: typeof blogData.excerpt === 'string' ? blogData.excerpt : undefined,
      }
    }).slice(0, 3)
  } catch (error) {
    console.error('Error fetching blogs:', error)
  }

  try {
    jobs = (await getPublishedJobs()).slice(0, 3)
  } catch (error) {
    console.error('Error fetching jobs:', error)
  }

  return { config, blogs, jobs }
}

export async function getJobsPageContent() {
  const jobs = await getPublishedJobs()

  return {
    jobs,
    filters: buildManualJobFilters(jobs),
    meta: {
      page: 1,
      per_page: 9,
      total: jobs.length,
      total_pages: Math.max(1, Math.ceil(jobs.length / 9)),
    },
    categoryGroups: JOBS_CATEGORY_GROUPS as Record<string, CategoryGroup>,
  }
}

export async function getJobsByCategoryContent(category: string) {
  const jobs = filterManualJobs(await getPublishedJobs(), { category })

  return {
    jobs,
    categoryGroups: JOBS_CATEGORY_GROUPS as Record<string, CategoryGroup>,
  }
}

export async function getJobDetailContent(slug: string) {
  const jobs = await getPublishedJobs()
  const job = jobs.find((item) => item.slug === slug) || null

  if (!job) {
    throw new Error('Job not found')
  }

  const relatedJobs = filterManualJobs(jobs, { category: job.category })
    .filter((item) => item.slug !== job.slug)
    .slice(0, 3)

  const firstSubcategory = job.subcategories?.[0] || ''
  const subcategoryRelatedJobs = firstSubcategory
    ? filterManualJobs(jobs, { subcategory: firstSubcategory })
        .filter((item) => item.slug !== job.slug)
        .slice(0, 3)
    : []

  return {
    job,
    relatedJobs,
    subcategoryRelatedJobs,
  }
}

export async function getBlogDetailContent(slug: string) {
  const db = getFirebaseAdminDb()
  const postsSnapshot = await db.collection('blogs').get()
  const posts = postsSnapshot.docs
    .filter((doc) => isPublicBlogRecord(doc.data() as Record<string, unknown>))
    .map((doc) => mapPublicBlogPost(doc.id, doc.data() as Record<string, unknown>))
  const post = posts.find((item) => item.slug === slug) || null

  if (!post) {
    return {
      post: null,
      relatedPosts: [] as PublicBlogPost[],
      tagRelatedPosts: [] as PublicBlogPost[],
      widgetState: {
        'blog-detail-related-category': true,
        'blog-detail-related-tags': true,
      },
    }
  }

  const relatedPosts = posts
    .filter((item) => item.slug !== post.slug)
    .filter((item) => (post.category ? item.category === post.category : true))
    .slice(0, 3)

  const tagRelatedPosts = posts
    .filter((item) => item.slug !== post.slug)
    .filter((item) => item.tags?.some((tag) => post.tags?.includes(tag)))
    .slice(0, 3)

  const widgetState: Record<string, boolean> = {
    'blog-detail-related-category': true,
    'blog-detail-related-tags': true,
  }

  try {
    const widgetSnapshot = await db.collection('layout_widgets').get()
    widgetSnapshot.forEach((widgetDoc) => {
      const widgetData = widgetDoc.data() as { active?: boolean }
      if (widgetDoc.id in widgetState) {
        widgetState[widgetDoc.id] = widgetData.active ?? true
      }
    })
  } catch (error) {
    console.error('Error fetching blog detail widgets:', error)
  }

  return { post, relatedPosts, tagRelatedPosts, widgetState }
}

async function getPublishedJobs() {
  const db = getFirebaseAdminDb()
  const jobsSnapshot = await db.collection('jobs').get()

  return sortManualJobs(
    jobsSnapshot.docs
      .map((doc) => mapManualJobRecord(doc.id, doc.data() as Record<string, unknown>))
      .filter((job) => job.status === 'published')
  )
}

function mapPublicBlogPost(id: string, blogData: Record<string, unknown>): PublicBlogPost {
  return {
    id,
    title: (blogData.title as string) || 'Untitled',
    slug: (blogData.slug as string) || id,
    excerptLabel: typeof blogData.excerptLabel === 'string' ? blogData.excerptLabel : undefined,
    excerpt: typeof blogData.excerpt === 'string' ? blogData.excerpt : undefined,
    content: typeof blogData.content === 'string' ? blogData.content : undefined,
    author: typeof blogData.author === 'string' ? blogData.author : undefined,
    category: typeof blogData.category === 'string' ? blogData.category : undefined,
    tags: Array.isArray(blogData.tags) ? (blogData.tags as string[]).filter(Boolean) : [],
    createdAt: serializeDateValue(blogData.createdAt),
    updatedAt: serializeDateValue(blogData.updatedAt),
    featuredImage: typeof blogData.featuredImage === 'string' ? blogData.featuredImage : undefined,
    featuredImageAlt: typeof blogData.featuredImageAlt === 'string' ? blogData.featuredImageAlt : undefined,
    featuredImageCaption: typeof blogData.featuredImageCaption === 'string' ? blogData.featuredImageCaption : undefined,
    image: typeof blogData.image === 'string' ? blogData.image : undefined,
    metaTitle: typeof blogData.metaTitle === 'string' ? blogData.metaTitle : undefined,
    metaDescription: typeof blogData.metaDescription === 'string' ? blogData.metaDescription : undefined,
    status: blogData.status === 'draft' ? 'draft' : 'published',
  }
}

function mergeHomepageConfig(base: HomepageConfig, incoming?: Partial<HomepageConfig>): HomepageConfig {
  if (!incoming) {
    return base
  }

  return {
    ...base,
    ...incoming,
    hero: { ...base.hero, ...(incoming.hero || {}) },
    stats: {
      ...base.stats,
      ...(incoming.stats || {}),
      items: incoming.stats?.items || base.stats.items,
    },
    features: {
      ...base.features,
      ...(incoming.features || {}),
      items: incoming.features?.items || base.features.items,
    },
    atsAnalysis: {
      ...base.atsAnalysis,
      ...(incoming.atsAnalysis || {}),
      items: incoming.atsAnalysis?.items || base.atsAnalysis.items,
    },
    howItWorks: {
      ...base.howItWorks,
      ...(incoming.howItWorks || {}),
      steps: incoming.howItWorks?.steps || base.howItWorks.steps,
    },
    testimonials: {
      ...base.testimonials,
      ...(incoming.testimonials || {}),
      items: incoming.testimonials?.items || base.testimonials.items,
    },
    blogs: { ...base.blogs, ...(incoming.blogs || {}) },
    jobs: { ...base.jobs, ...(incoming.jobs || {}) },
    appDownload: { ...base.appDownload, ...(incoming.appDownload || {}) },
    cta: { ...base.cta, ...(incoming.cta || {}) },
  }
}
