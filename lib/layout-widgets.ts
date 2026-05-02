export interface LayoutWidgetConfig {
  id: string
  label: string
  page: string
  description: string
  active: boolean
  updatedAt?: any
}

export const LAYOUT_WIDGETS: LayoutWidgetConfig[] = [
  {
    id: 'blog-detail-related-category',
    label: 'Blog Related by Category',
    page: 'Blog Detail',
    description: 'Show related blog posts based on the current article category.',
    active: true,
  },
  {
    id: 'blog-detail-related-tags',
    label: 'Blog Related by Tags',
    page: 'Blog Detail',
    description: 'Show related blog posts based on overlapping tags.',
    active: true,
  },
  {
    id: 'job-detail-related-category',
    label: 'Job Related by Category',
    page: 'Job Detail',
    description: 'Show related jobs based on the current job category.',
    active: true,
  },
  {
    id: 'job-detail-related-subcategories',
    label: 'Job Related by Subcategories',
    page: 'Job Detail',
    description: 'Show related jobs based on overlapping subcategories.',
    active: true,
  },
]

export const LAYOUT_WIDGET_IDS = new Set(LAYOUT_WIDGETS.map((widget) => widget.id))
