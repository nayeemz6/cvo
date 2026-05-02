export type BuiltInPageId =
  | 'home'
  | 'cvoptimizer'
  | 'ats-checker'
  | 'jobs'
  | 'blog'
  | 'about'
  | 'contact'
  | 'premium'

export type BuiltInPageDefinition = {
  id: BuiltInPageId
  title: string
  path: string
  description: string
}

export const BUILT_IN_PAGES: BuiltInPageDefinition[] = [
  { id: 'home', title: 'Home', path: '/', description: 'Homepage and landing experience.' },
  { id: 'cvoptimizer', title: 'CV Optimizer', path: '/cvoptimizer', description: 'CV optimizer, builder, and cover letter workspace.' },
  { id: 'ats-checker', title: 'ATS Checker', path: '/ats-checker', description: 'ATS score and keyword analysis page.' },
  { id: 'jobs', title: 'Jobs', path: '/jobs', description: 'Job listings, categories, and job detail pages.' },
  { id: 'blog', title: 'Blog', path: '/blog', description: 'Blog listing and article pages.' },
  { id: 'about', title: 'About', path: '/about', description: 'Company about page.' },
  { id: 'contact', title: 'Contact', path: '/contact', description: 'Contact page and inquiry form.' },
  { id: 'premium', title: 'Premium', path: '/premium', description: 'Premium checkout return/status page.' },
] as const

export type BuiltInPageVisibility = Record<BuiltInPageId, boolean>

export function getDefaultBuiltInPageVisibility(): BuiltInPageVisibility {
  return {
    home: true,
    cvoptimizer: true,
    'ats-checker': true,
    jobs: true,
    blog: true,
    about: true,
    contact: true,
    premium: true,
  }
}
