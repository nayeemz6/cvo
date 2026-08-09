export type PremiumInterval = 'weekly' | 'monthly' | 'yearly'
export type StripeMode = 'test' | 'live'
export type PremiumTool = 'cvOptimizer' | 'atsChecker' | 'coverLetter'

export interface PremiumSettings {
  premiumEnabled: boolean
  premiumPrice: number
  premiumWeeklyPrice: number
  premiumMonthlyPrice: number
  premiumYearlyPrice: number
  premiumYearlyDiscountPercentage: number
  cvOptimizerDailyLimitEnabled: boolean
  atsCheckerDailyLimitEnabled: boolean
  coverLetterDailyLimitEnabled: boolean
  premiumToolsOnly: boolean
  cvOptimizerPremiumOnly: boolean
  atsCheckerPremiumOnly: boolean
  coverLetterPremiumOnly: boolean
  freeDailyToolLimit: number
  premiumCurrency: 'GBP' | 'USD' | 'EUR'
  premiumInterval: PremiumInterval
  stripeMode: StripeMode
  premiumName: string
  premiumDescription: string
  premiumFeatures: string[]
  premiumCategories: string[]
  freeCategories: string[]
  adsEnabled: boolean
  premiumUsersAdFree: boolean
  premiumFaqs: Array<{ question: string; answer: string }>
}

export const PREMIUM_CATEGORY_DEFINITIONS = [
  { id: 'visa-sponsored', emoji: '', label: 'Visa Sponsored' },
  { id: 'remote', emoji: '', label: 'Remote & Work From Home' },
  { id: 'high-salary', emoji: '', label: '100K High Salary' },
  { id: 'startup', emoji: '', label: 'Startup & Scale-up' },
  { id: 'expat-relocation', emoji: '', label: 'Expat & Relocation' },
  { id: 'career-change', emoji: '', label: 'Career Change' },
] as const

export const FREE_CATEGORY_DEFINITIONS = [
  { id: 'graduate', emoji: '', label: 'Graduate & Entry Level' },
  { id: 'part-time', emoji: '', label: 'Part-time & Flexible' },
  { id: 'technology', emoji: '', label: 'Technology' },
  { id: 'healthcare', emoji: '', label: 'Healthcare' },
  { id: 'finance', emoji: '', label: 'Finance' },
  { id: 'engineering', emoji: '', label: 'Engineering' },
  { id: 'marketing', emoji: '', label: 'Marketing' },
  { id: 'sales', emoji: '', label: 'Sales' },
  { id: 'education', emoji: '', label: 'Education' },
  { id: 'customer-service', emoji: '', label: 'Customer Service' },
  { id: 'hr', emoji: '', label: 'HR' },
  { id: 'legal', emoji: '', label: 'Legal' },
  { id: 'design', emoji: '', label: 'Design' },
  { id: 'operations', emoji: '', label: 'Operations' },
  { id: 'construction', emoji: '', label: 'Construction' },
  { id: 'hospitality', emoji: '', label: 'Hospitality' },
] as const

export const SPECIAL_CATEGORY_PILLS = [
  ...PREMIUM_CATEGORY_DEFINITIONS,
  { id: 'graduate', emoji: '', label: 'Graduate' },
  { id: 'part-time', emoji: '', label: 'Part-time' },
] as const

export const JOB_CATEGORY_OPTIONS = [
  ...PREMIUM_CATEGORY_DEFINITIONS,
  ...FREE_CATEGORY_DEFINITIONS,
] as const

export const JOB_SUBCATEGORY_OPTIONS: Record<string, string[]> = {
  'visa-sponsored': [
    'Skilled Worker Visa (UK)',
    'Health & Care Visa',
    'Global Talent Visa',
    'Tier 2 Sponsorship',
    'Relocation Package Included',
    'Certificate of Sponsorship',
    'International Applicants Welcome',
    'EU Blue Card (Europe)',
    'H-1B Visa (USA)',
    'Work Permit Provided',
  ],
  remote: [
    'Fully Remote',
    'Hybrid Remote (2-3 days home)',
    'Remote UK Only',
    'Remote Europe',
    'Remote Worldwide',
    'Work From Home',
    'Digital Nomad Friendly',
    'Async First',
    'Remote Part-time',
    'Remote Contract',
  ],
  'high-salary': [
    '£100k - £150k',
    '£150k+',
    'Competitive + Bonus',
    'Equity Included',
    'Commission Based',
    'Director Level',
    'Executive & C-Suite',
  ],
  startup: [
    'Pre-Seed & Seed Stage',
    'Series A',
    'Series B',
    'Series C+',
    'Venture Backed',
    'Equity & Stock Options',
    'Fast Growing',
    'Tech Startup',
    'Fintech',
    'HealthTech',
    'EdTech',
    'SaaS',
  ],
  'expat-relocation': [
    'Relocate to UAE/Dubai',
    'Relocate to USA',
    'Relocate to Canada',
    'Relocate to Australia',
    'Relocate to Singapore',
    'Relocate to Europe',
    'Relocate to Germany',
    'Relocate to Netherlands',
    'Full Relocation Package',
    'Flights & Accommodation Included',
  ],
  'career-change': [
    'Full Training Provided',
    'No Experience Required',
    'Transferable Skills Welcome',
    'Bootcamp Graduates Welcome',
    'From Military to Civilian',
    'From Teaching to Corporate',
    'From Retail to Tech',
    'From Finance to Tech',
    'Returnship Programmes',
    'Second Career',
  ],
  graduate: [
    'Graduate Scheme',
    'Internship',
    'Placement Year',
    'Apprenticeship',
    'School Leaver',
    'Trainee',
    'Junior Role',
    'No Experience Required',
    'Summer Internship',
    'T-Level Placement',
  ],
  'part-time': [
    'Part-time',
    'Flexible Hours',
    'Job Share',
    'Compressed Hours',
    'Term-time Only',
    'School Hours',
    'Weekend Work',
    'Evening Work',
    'Zero Hours Contract',
    'Casual Work',
  ],
  technology: [
    'Software Development',
    'Web Development',
    'DevOps & Cloud',
    'Data Science',
    'Cybersecurity',
    'AI & Machine Learning',
    'Mobile Development',
    'UI/UX Design',
    'QA & Testing',
    'IT Support',
    'Blockchain',
    'Game Development',
    'Product Management',
    'Database Administration',
    'Technical Writing',
  ],
  healthcare: [
    'Nursing & Midwifery',
    'Doctors & Physicians',
    'Pharmacy',
    'Physiotherapy',
    'Mental Health',
    'Dentistry',
    'Healthcare Admin',
    'Care Worker',
    'Paramedic',
    'Radiography',
    'Occupational Therapy',
    'Medical Research',
  ],
  finance: [
    'Accountancy & Audit',
    'Investment Banking',
    'Financial Analysis',
    'Risk & Compliance',
    'Tax & VAT',
    'Payroll',
    'Insurance',
    'Bookkeeping',
    'Treasury',
    'Financial Planning',
    'Fintech',
    'Mortgage & Lending',
  ],
  engineering: [
    'Civil & Structural',
    'Mechanical',
    'Electrical',
    'Chemical',
    'Aerospace',
    'Automotive',
    'Manufacturing',
    'Process Engineering',
    'Robotics & Automation',
    'Environmental',
    'Renewable Energy',
    'Defence',
  ],
  marketing: [
    'Digital Marketing',
    'SEO & Content',
    'Social Media',
    'PPC & Paid Ads',
    'Email Marketing',
    'Brand Management',
    'PR & Communications',
    'Copywriting',
    'Influencer Marketing',
    'Market Research',
    'Growth Marketing',
    'Affiliate Marketing',
  ],
  sales: [
    'B2B Sales',
    'B2C Sales',
    'Account Management',
    'Business Development',
    'SaaS Sales',
    'Enterprise Sales',
    'Inside Sales',
    'Field Sales',
    'Customer Success',
    'Telesales',
    'Pre-Sales',
    'Channel Sales',
  ],
  education: [
    'Primary Teaching',
    'Secondary Teaching',
    'University Lecturing',
    'Special Educational Needs',
    'Online Teaching',
    'Corporate Training',
    'TEFL & ESL',
    'Early Years',
    'Teaching Assistant',
    'Educational Admin',
    'Careers Advisor',
    'School Leadership',
  ],
  'customer-service': [
    'Customer Service Advisor',
    'Call Centre',
    'Technical Support',
    'Live Chat',
    'Customer Success',
    'Help Desk',
    'Complaints Handler',
    'Customer Experience',
    'Service Desk',
    'After Sales Support',
  ],
  hr: [
    'HR Generalist',
    'Recruitment & Talent',
    'HR Business Partner',
    'Learning & Development',
    'Compensation & Benefits',
    'People Operations',
    'Employee Relations',
    'Diversity & Inclusion',
    'Payroll HR',
    'Workforce Planning',
    'HRIS',
    'Organisational Development',
  ],
  legal: [
    'Solicitor',
    'Paralegal',
    'Compliance Officer',
    'Contract Management',
    'Legal Secretary',
    'In-house Counsel',
    'GDPR & Data Protection',
    'Employment Law',
    'Commercial Law',
    'Property Law',
    'Immigration Law',
    'Regulatory Affairs',
  ],
  design: [
    'Graphic Design',
    'Brand Design',
    'Motion Graphics',
    'Video Production',
    'Photography',
    'UI Design',
    'UX Design',
    'Animation',
    'Interior Design',
    'Fashion Design',
    'Art Direction',
    'Content Creation',
  ],
  operations: [
    'Supply Chain',
    'Warehouse',
    'Project Management',
    'Procurement',
    'Transport & Fleet',
    'Inventory Management',
    'Fulfilment',
    'Import & Export',
    'Facilities Management',
    'Process Improvement',
    'Agile & Scrum',
    'Business Analysis',
  ],
  construction: [
    'Site Management',
    'Quantity Surveying',
    'Architecture',
    'Electrical',
    'Plumbing & Gas',
    'HVAC',
    'Carpentry & Joinery',
    'Bricklaying',
    'Health & Safety',
    'BIM',
    'Structural Engineering',
    'Project Management',
  ],
  hospitality: [
    'Hotel Management',
    'Chef & Catering',
    'Bar & Restaurant',
    'Events Management',
    'Travel & Tourism',
    'Housekeeping',
    'Front of House',
    'Cabin Crew',
    'Cruise & Aviation',
    'Spa & Leisure',
    'Conference & Banqueting',
    'Revenue Management',
  ],
}

export const DEFAULT_PREMIUM_SETTINGS: PremiumSettings = {
  premiumEnabled: false,
  premiumPrice: 3.95,
  premiumWeeklyPrice: 0.95,
  premiumMonthlyPrice: 3.95,
  premiumYearlyPrice: 19.95,
  premiumYearlyDiscountPercentage: 58,
  cvOptimizerDailyLimitEnabled: false,
  atsCheckerDailyLimitEnabled: false,
  coverLetterDailyLimitEnabled: false,
  premiumToolsOnly: false,
  cvOptimizerPremiumOnly: true,
  atsCheckerPremiumOnly: true,
  coverLetterPremiumOnly: true,
  freeDailyToolLimit: 3,
  premiumCurrency: 'GBP',
  premiumInterval: 'monthly',
  stripeMode: 'live',
  premiumName: 'CVOPTIMIZER Pro',
  premiumDescription: 'Unlock exclusive job categories and browse ad-free',
  premiumFeatures: [
    'Access to Visa Sponsored jobs',
    'Access to Remote & WFH jobs',
    'Access to 100K High Salary jobs',
    'Access to Startup & Scale-up jobs',
    'Access to Expat & Relocation jobs',
    'Access to Career Change jobs',
    '100% Ad-free browsing',
    'Priority job alerts',
    'Early access to new features',
  ],
  premiumCategories: PREMIUM_CATEGORY_DEFINITIONS.map((category) => category.id),
  freeCategories: FREE_CATEGORY_DEFINITIONS.map((category) => category.id),
  adsEnabled: true,
  premiumUsersAdFree: true,
  premiumFaqs: [
    {
      question: 'Can I activate premium right now?',
      answer: 'Yes. You can activate premium instantly from the paywall popup and start using Pro features right away.',
    },
    {
      question: 'What happens when premium is turned off?',
      answer: 'All users can browse every job category and the premium page automatically redirects back to the homepage.',
    },
  ],
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

const premiumAliases: Record<string, string> = {
  'visa-sponsored-jobs': 'visa-sponsored',
  'visa-sponsored-job': 'visa-sponsored',
  'remote-wfh': 'remote',
  'remote-work-from-home': 'remote',
  'work-from-home': 'remote',
  'high-salary-100k': 'high-salary',
  '100k-salary': 'high-salary',
  'high-salary-50k': 'high-salary',
  '50k-salary': 'high-salary',
  'startup-scale-up': 'startup',
  'scale-up': 'startup',
  'expat-relocation': 'expat-relocation',
  'expat-and-relocation': 'expat-relocation',
  relocation: 'expat-relocation',
  'career-change-jobs': 'career-change',
  'career-change-job': 'career-change',
}

export function normalizeCategoryId(value?: string | null) {
  if (!value) {
    return ''
  }

  const slug = slugify(value)
  return premiumAliases[slug] || slug
}

export function isPremiumCategory(categoryId: string, settings?: Partial<PremiumSettings> | null) {
  const normalized = normalizeCategoryId(categoryId)
  const premiumCategories = settings?.premiumCategories || DEFAULT_PREMIUM_SETTINGS.premiumCategories
  return premiumCategories.includes(normalized)
}

export function requiresPremiumToolAccess(settings: PremiumSettings, isPremiumUser: boolean, tool: PremiumTool) {
  if (!settings.premiumEnabled || !settings.premiumToolsOnly || isPremiumUser) {
    return false
  }

  if (tool === 'cvOptimizer') {
    return settings.cvOptimizerPremiumOnly
  }

  if (tool === 'atsChecker') {
    return settings.atsCheckerPremiumOnly
  }

  return settings.coverLetterPremiumOnly
}

export function mergePremiumSettings(settings?: Partial<PremiumSettings> | null): PremiumSettings {
  const weeklyPrice = settings?.premiumWeeklyPrice ?? DEFAULT_PREMIUM_SETTINGS.premiumWeeklyPrice
  const monthlyPrice = settings?.premiumMonthlyPrice ?? settings?.premiumPrice ?? DEFAULT_PREMIUM_SETTINGS.premiumMonthlyPrice
  const yearlyDiscountPercentage =
    settings?.premiumYearlyDiscountPercentage ?? DEFAULT_PREMIUM_SETTINGS.premiumYearlyDiscountPercentage
  const yearlyPrice =
    settings?.premiumYearlyPrice ??
    Number((monthlyPrice * 12 * (1 - yearlyDiscountPercentage / 100)).toFixed(2))

  return {
    ...DEFAULT_PREMIUM_SETTINGS,
    ...(settings || {}),
    premiumPrice: monthlyPrice,
    premiumWeeklyPrice: weeklyPrice,
    premiumMonthlyPrice: monthlyPrice,
    premiumYearlyPrice: yearlyPrice,
    premiumYearlyDiscountPercentage: yearlyDiscountPercentage,
    premiumFeatures:
      settings?.premiumFeatures && settings.premiumFeatures.length > 0
        ? settings.premiumFeatures.filter(Boolean)
        : DEFAULT_PREMIUM_SETTINGS.premiumFeatures,
    premiumCategories:
      settings?.premiumCategories && settings.premiumCategories.length > 0
        ? settings.premiumCategories.map(normalizeCategoryId).filter(Boolean)
        : DEFAULT_PREMIUM_SETTINGS.premiumCategories,
    freeCategories:
      settings?.freeCategories && settings.freeCategories.length > 0
        ? settings.freeCategories.map(normalizeCategoryId).filter(Boolean)
        : DEFAULT_PREMIUM_SETTINGS.freeCategories,
    premiumFaqs:
      settings?.premiumFaqs && settings.premiumFaqs.length > 0
        ? settings.premiumFaqs.filter((item) => item?.question && item?.answer)
        : DEFAULT_PREMIUM_SETTINGS.premiumFaqs,
  }
}

export function addDays(date: Date, days: number) {
  const nextDate = new Date(date)
  nextDate.setDate(nextDate.getDate() + days)
  return nextDate
}

export function parseFirestoreDate(value: unknown) {
  if (!value) {
    return null
  }

  if (typeof value === 'object' && value !== null) {
    const timestampValue = value as { toDate?: () => Date }

    if (typeof timestampValue.toDate === 'function') {
      return timestampValue.toDate()
    }

    if (value instanceof Date) {
      return value
    }
  }

  if (typeof value === 'string' || typeof value === 'number') {
    const parsedDate = new Date(value)
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate
  }

  return null
}

export function hasPremiumAccess(profile?: { isPremium?: boolean; premiumExpiry?: unknown } | null) {
  if (!profile?.isPremium) {
    return false
  }

  const expiryDate = parseFirestoreDate(profile.premiumExpiry)

  if (!expiryDate) {
    return true
  }

  return expiryDate.getTime() >= Date.now()
}

