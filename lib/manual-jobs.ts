import { FREE_CATEGORY_DEFINITIONS, PREMIUM_CATEGORY_DEFINITIONS, normalizeCategoryId } from '@/lib/premium'

export type CategoryGroup = 'premium' | 'free'
export type JobStatus = 'draft' | 'published' | 'archived'

export interface ManualJob {
  id: string
  title: string
  company: string
  location: string
  category: string
  subcategories: string[]
  tags: string[]
  salary: string | null
  benefits: string[]
  jobTypes: string[]
  jobType: string
  type: string
  experience: string
  description: string
  requirements: string[]
  applyUrl: string
  slug: string
  status: JobStatus
  publishedAt: string | null
  archivedAt?: string | null
  createdAt: string | null
  updatedAt: string | null
  access: {
    group: CategoryGroup
    isPremium: boolean
  }
  source?: Record<string, unknown> | null
  classification?: Record<string, unknown> | null
}

export const JOBS_CATEGORY_GROUPS = Object.fromEntries([
  ...PREMIUM_CATEGORY_DEFINITIONS.map((category) => [category.id, 'premium']),
  ...FREE_CATEGORY_DEFINITIONS.map((category) => [category.id, 'free']),
]) as Record<string, CategoryGroup>

export function serializeManualDate(value: unknown): string | null {
  if (!value) {
    return null
  }

  if (typeof value === 'string') {
    return value
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString()
  }

  return null
}

function serializeManualValue(value: unknown): unknown {
  const serializedDate = serializeManualDate(value)
  if (serializedDate !== null) {
    return serializedDate
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeManualValue(item))
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nestedValue]) => [
        key,
        serializeManualValue(nestedValue),
      ])
    )
  }

  return value
}

export function slugifyJobTitle(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[]
  }

  const seen = new Set<string>()
  const normalized: string[] = []

  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }

    const trimmed = item.trim()
    if (!trimmed) {
      continue
    }

    const key = trimmed.toLowerCase()
    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    normalized.push(trimmed)
  }

  return normalized
}

export function normalizeManualJobStatus(value: unknown, fallback?: { publishedAt?: unknown; archivedAt?: unknown; isPublished?: unknown; isArchived?: unknown; active?: unknown }): JobStatus {
  const rawStatus = typeof value === 'string' ? value.trim().toLowerCase() : ''

  if (['published', 'publish', 'active', 'live', 'public'].includes(rawStatus)) {
    return 'published'
  }

  if (['archived', 'archive', 'inactive', 'closed'].includes(rawStatus)) {
    return 'archived'
  }

  if (['draft', 'pending'].includes(rawStatus)) {
    return 'draft'
  }

  if (fallback?.isArchived || fallback?.archivedAt) {
    return 'archived'
  }

  if (fallback?.isPublished || fallback?.active || fallback?.publishedAt) {
    return 'published'
  }

  return 'draft'
}

export function mapManualJobRecord(id: string, data: Record<string, unknown>): ManualJob {
  const jobTypes = normalizeStringArray(data.jobTypes)
  const primaryType = jobTypes[0] || (typeof data.jobType === 'string' ? data.jobType.trim() : '') || (typeof data.type === 'string' ? data.type.trim() : '')
  const category = normalizeCategoryId(typeof data.category === 'string' ? data.category : '')
  const status = normalizeManualJobStatus(data.status, {
    publishedAt: data.publishedAt,
    archivedAt: data.archivedAt,
    isPublished: data.isPublished,
    isArchived: data.isArchived,
    active: data.active,
  })
  const categoryGroup = JOBS_CATEGORY_GROUPS[category] || 'free'

  return {
    id,
    title: typeof data.title === 'string' ? data.title.trim() : '',
    company: typeof data.company === 'string' ? data.company.trim() : '',
    location: typeof data.location === 'string' ? data.location.trim() : '',
    category,
    subcategories: normalizeStringArray(data.subcategories),
    tags: normalizeStringArray(data.tags),
    salary: typeof data.salary === 'string' && data.salary.trim() ? data.salary.trim() : null,
    benefits: normalizeStringArray(data.benefits),
    jobTypes: jobTypes.length > 0 ? jobTypes : primaryType ? [primaryType] : [],
    jobType: primaryType,
    type: primaryType,
    experience: typeof data.experience === 'string' ? data.experience.trim() : '',
    description: typeof data.description === 'string' ? data.description : '',
    requirements: normalizeStringArray(data.requirements),
    applyUrl: typeof data.applyUrl === 'string' ? data.applyUrl.trim() : '',
    slug: typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : slugifyJobTitle(typeof data.title === 'string' ? data.title : id),
    status,
    publishedAt: serializeManualDate(data.publishedAt),
    archivedAt: serializeManualDate(data.archivedAt),
    createdAt: serializeManualDate(data.createdAt),
    updatedAt: serializeManualDate(data.updatedAt),
    access: {
      group: categoryGroup,
      isPremium: categoryGroup === 'premium',
    },
    source:
      data.source && typeof data.source === 'object'
        ? (serializeManualValue(data.source) as Record<string, unknown>)
        : null,
    classification:
      data.classification && typeof data.classification === 'object'
        ? (serializeManualValue(data.classification) as Record<string, unknown>)
        : null,
  }
}

export function sortManualJobs(items: ManualJob[]) {
  return [...items].sort((left, right) => {
    const leftDate = left.createdAt ? new Date(left.createdAt).getTime() : 0
    const rightDate = right.createdAt ? new Date(right.createdAt).getTime() : 0
    return rightDate - leftDate
  })
}

export function buildManualJobFilters(jobs: ManualJob[]) {
  const categories = new Set<string>()
  const locations = new Set<string>()
  const types = new Set<string>()
  const subcategories = new Set<string>()
  const subcategoriesByCategory = new Map<string, Set<string>>()

  for (const job of jobs) {
    if (job.category) {
      categories.add(job.category)
      if (!subcategoriesByCategory.has(job.category)) {
        subcategoriesByCategory.set(job.category, new Set<string>())
      }
    }

    if (job.location) {
      locations.add(job.location)
    }

    for (const jobType of job.jobTypes) {
      types.add(jobType)
    }

    for (const subcategory of job.subcategories) {
      subcategories.add(subcategory)
      if (job.category) {
        subcategoriesByCategory.get(job.category)?.add(subcategory)
      }
    }
  }

  return {
    categories: Array.from(categories).sort((a, b) => a.localeCompare(b)),
    locations: Array.from(locations).sort((a, b) => a.localeCompare(b)),
    types: Array.from(types).sort((a, b) => a.localeCompare(b)),
    subcategories: Array.from(subcategories).sort((a, b) => a.localeCompare(b)),
    subcategoriesByCategory: Object.fromEntries(
      Array.from(subcategoriesByCategory.entries())
        .map(([category, values]) => [category, Array.from(values).sort((a, b) => a.localeCompare(b))])
        .filter(([, values]) => values.length > 0)
    ) as Record<string, string[]>,
  }
}

export function filterManualJobs(
  jobs: ManualJob[],
  filters: {
    search?: string
    location?: string
    jobType?: string
    category?: string
    subcategory?: string
    status?: JobStatus
  }
) {
  const search = filters.search?.trim().toLowerCase() || ''
  const location = filters.location?.trim().toLowerCase() || ''
  const jobType = filters.jobType?.trim().toLowerCase() || ''
  const category = normalizeCategoryId(filters.category || '')
  const subcategory = filters.subcategory?.trim().toLowerCase() || ''

  return jobs.filter((job) => {
    if (filters.status && job.status !== filters.status) {
      return false
    }

    if (location && job.location.toLowerCase() !== location) {
      return false
    }

    if (jobType && !job.jobTypes.some((value) => value.toLowerCase() === jobType)) {
      return false
    }

    if (category && job.category !== category) {
      return false
    }

    if (subcategory && !job.subcategories.some((value) => value.toLowerCase() === subcategory)) {
      return false
    }

    if (search) {
      const haystack = [job.title, job.company, job.location, job.category, ...job.tags, ...job.subcategories].join(' ').toLowerCase()
      if (!haystack.includes(search)) {
        return false
      }
    }

    return true
  })
}
