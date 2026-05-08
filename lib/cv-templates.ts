export interface CvTemplateOption {
  id: string
  label: string
  description?: string
  accessLevel: 'free' | 'pro'
  enabled: boolean
  sortOrder: number
}

export interface CvOptimizerModeConfig {
  advancedEnabled: boolean
  advancedAccessLevel: 'free' | 'pro'
}

export interface ToolRelatedPostsConfig {
  cvOptimizerBlogIds: string[]
  atsCheckerBlogIds: string[]
  eyebrow: string
  heading: string
  ctaLabel: string
  fallbackCategory: string
}

export interface CvToolConfig {
  templates: CvTemplateOption[]
  optimizerModes: CvOptimizerModeConfig
  relatedPosts: ToolRelatedPostsConfig
}

export const DEFAULT_CV_OPTIMIZER_MODE_CONFIG: CvOptimizerModeConfig = {
  advancedEnabled: true,
  advancedAccessLevel: 'free',
}

export const DEFAULT_TOOL_RELATED_POSTS_CONFIG: ToolRelatedPostsConfig = {
  cvOptimizerBlogIds: [],
  atsCheckerBlogIds: [],
  eyebrow: 'Related articles',
  heading: 'Career advice to keep moving',
  ctaLabel: 'View all posts',
  fallbackCategory: 'CV Tips',
}

export const DEFAULT_CV_TEMPLATES: CvTemplateOption[] = [
  {
    id: 'default',
    label: 'Default',
    description: 'Balanced default layout for most roles.',
    accessLevel: 'free',
    enabled: true,
    sortOrder: 0,
  },
  {
    id: 'modern',
    label: 'Modern',
    description: 'Clean contemporary layout with stronger visual hierarchy.',
    accessLevel: 'free',
    enabled: true,
    sortOrder: 1,
  },
  {
    id: 'classic',
    label: 'Classic',
    description: 'Traditional resume style suited to conservative industries.',
    accessLevel: 'free',
    enabled: true,
    sortOrder: 2,
  },
]

function normalizeText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeSortOrder(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function normalizeCvTemplateList(value: unknown): CvTemplateOption[] {
  const source = Array.isArray(value) ? value : DEFAULT_CV_TEMPLATES

  const normalized = source
    .map((item, index) => {
      if (!item || typeof item !== 'object') {
        return null
      }

      const record = item as Record<string, unknown>
      const id = normalizeText(record.id)
      const label = normalizeText(record.label)

      if (!id || !label) {
        return null
      }

      const template: CvTemplateOption = {
        id,
        label,
        description: normalizeText(record.description) || undefined,
        accessLevel: record.accessLevel === 'pro' ? 'pro' : 'free',
        enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
        sortOrder: normalizeSortOrder(record.sortOrder, index),
      }

      return template
    })
    .filter((item): item is CvTemplateOption => Boolean(item))

  if (normalized.length === 0) {
    return DEFAULT_CV_TEMPLATES
  }

  const deduped = normalized.filter((item, index, list) => list.findIndex((entry) => entry.id === item.id) === index)

  return deduped.sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))
}

export function normalizeCvToolConfig(value: unknown): CvToolConfig {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const optimizerModes =
    record.optimizerModes && typeof record.optimizerModes === 'object'
      ? (record.optimizerModes as Record<string, unknown>)
      : {}
  const relatedPosts =
    record.relatedPosts && typeof record.relatedPosts === 'object'
      ? (record.relatedPosts as Record<string, unknown>)
      : {}

  return {
    templates: normalizeCvTemplateList(record.templates),
    optimizerModes: {
      advancedEnabled:
        typeof optimizerModes.advancedEnabled === 'boolean'
          ? optimizerModes.advancedEnabled
          : DEFAULT_CV_OPTIMIZER_MODE_CONFIG.advancedEnabled,
      advancedAccessLevel:
        optimizerModes.advancedAccessLevel === 'pro'
          ? 'pro'
          : DEFAULT_CV_OPTIMIZER_MODE_CONFIG.advancedAccessLevel,
    },
    relatedPosts: {
      cvOptimizerBlogIds: normalizeStringList(relatedPosts.cvOptimizerBlogIds),
      atsCheckerBlogIds: normalizeStringList(relatedPosts.atsCheckerBlogIds),
      eyebrow: normalizeText(relatedPosts.eyebrow) || DEFAULT_TOOL_RELATED_POSTS_CONFIG.eyebrow,
      heading: normalizeText(relatedPosts.heading) || DEFAULT_TOOL_RELATED_POSTS_CONFIG.heading,
      ctaLabel: normalizeText(relatedPosts.ctaLabel) || DEFAULT_TOOL_RELATED_POSTS_CONFIG.ctaLabel,
      fallbackCategory:
        normalizeText(relatedPosts.fallbackCategory) || DEFAULT_TOOL_RELATED_POSTS_CONFIG.fallbackCategory,
    },
  }
}

function normalizeStringList(value: unknown) {
  return Array.isArray(value)
    ? Array.from(new Set(value.map((item) => normalizeText(item)).filter(Boolean)))
    : []
}

export function getEnabledCvTemplates(templates: CvTemplateOption[]) {
  const enabled = templates.filter((template) => template.enabled)
  return enabled.length > 0 ? enabled : DEFAULT_CV_TEMPLATES.filter((template) => template.enabled)
}

export function isCvTemplateAccessible(
  template: CvTemplateOption | undefined,
  isPremiumUser: boolean,
  unlockedTemplateIds: string[] = []
) {
  if (!template) {
    return false
  }

  return (
    template.accessLevel === 'free' ||
    isPremiumUser ||
    unlockedTemplateIds.includes(template.id)
  )
}

export function getAccessibleCvTemplates(
  templates: CvTemplateOption[],
  isPremiumUser: boolean,
  unlockedTemplateIds: string[] = []
) {
  return getEnabledCvTemplates(templates).filter((template) =>
    isCvTemplateAccessible(template, isPremiumUser, unlockedTemplateIds)
  )
}

export function normalizeCvTemplateId(value: unknown, templates: CvTemplateOption[] = DEFAULT_CV_TEMPLATES) {
  const nextValue = normalizeText(value)
  const enabledTemplates = getEnabledCvTemplates(templates)
  const allTemplates = templates.length > 0 ? templates : DEFAULT_CV_TEMPLATES

  if (nextValue && allTemplates.some((template) => template.id === nextValue)) {
    return nextValue
  }

  return enabledTemplates[0]?.id || DEFAULT_CV_TEMPLATES[0].id
}

export function getCvTemplateLabel(templateId: string, templates: CvTemplateOption[] = DEFAULT_CV_TEMPLATES) {
  const match = templates.find((template) => template.id === templateId)
  if (match) {
    return match.label
  }

  if (!templateId.trim()) {
    return 'Default'
  }

  return templateId
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}
