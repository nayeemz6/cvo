export const TARGET_ROLE_OPTIONS = [
  'Software Engineer',
  'Backend Engineer',
  'Frontend Engineer',
  'Full-Stack Developer',
  'Data Analyst',
  'Data Scientist',
  'Product Manager',
  'UI/UX Designer',
  'Business Analyst',
  'Project Manager',
  'Marketing Manager',
  'Sales Executive',
  'Customer Success Manager',
  'Operations Manager',
  'HR Manager',
  'Recruiter',
  'Accountant',
  'Financial Analyst',
  'Teacher',
  'Healthcare Assistant',
  'Registered Nurse',
  'Administrative Assistant',
] as const

export const TARGET_INDUSTRY_OPTIONS = [
  'Technology',
  'FinTech',
  'HealthTech',
  'E-commerce',
  'SaaS',
  'AI / Machine Learning',
  'Education',
  'Consulting',
  'Healthcare',
  'Banking',
  'Retail',
  'Marketing & Advertising',
  'Human Resources',
  'Logistics & Supply Chain',
  'Manufacturing',
  'Hospitality',
  'Government',
  'Nonprofit',
  'Media & Communications',
  'Real Estate',
] as const

export const COVER_LETTER_TONE_OPTIONS = [
  { value: 'formal', label: 'Formal' },
  { value: 'confident', label: 'Confident' },
  { value: 'concise', label: 'Concise' },
] as const

export const CV_MODE_OPTIONS = [
  {
    value: 'tech',
    label: 'Technology',
    description: 'Keeps projects and tech stack fields visible.',
  },
  {
    value: 'general',
    label: 'General',
    description: 'Removes project-heavy and tech stack focused fields.',
  },
] as const

export const EMPLOYMENT_TYPE_OPTIONS = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
  { value: 'freelance', label: 'Freelance' },
  { value: 'temporary', label: 'Temporary' },
] as const

export const DEFAULT_TECH_SKILL_SUGGESTIONS = [
  'Python',
  'JavaScript',
  'TypeScript',
  'Node.js',
  'React',
  'Next.js',
  'Django',
  'FastAPI',
  'HTML',
  'CSS',
] as const
