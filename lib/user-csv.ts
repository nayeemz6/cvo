import { hasPremiumAccess } from './premium'

interface Usage {
  totalUses?: number
  count?: number
  lastUsedAt?: unknown
}

export interface UserCsvRecord {
  id: string
  uid?: string
  email?: string
  firstName?: string
  lastName?: string
  displayName?: string
  phone?: string
  location?: string
  jobTitle?: string
  deviceType?: string
  active?: boolean
  isPremium?: boolean
  premiumInterval?: string | null
  premiumExpiry?: unknown
  createdAt?: unknown
  lastLoginAt?: unknown
  hasBuiltCv?: boolean
  firstCvCreatedAt?: unknown
  wishlistedJobs?: string[]
  toolUsage?: Partial<Record<'cvOptimizer' | 'atsChecker' | 'coverLetter', Usage>>
}

function csvDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  let date: Date
  if (value instanceof Date) date = value
  else if (typeof value === 'string' || typeof value === 'number') date = new Date(value)
  else if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    const converted: unknown = value.toDate()
    if (!(converted instanceof Date)) return ''
    date = converted
  } else if (typeof value === 'object') {
    const seconds = '_seconds' in value ? value._seconds : 'seconds' in value ? value.seconds : undefined
    if (typeof seconds !== 'number') return ''
    date = new Date(seconds * 1000)
  } else return ''
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

function cell(value: string | number): string {
  const text = String(value)
  // Quoting alone does not stop Excel from executing user-supplied formulas.
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

function uses(usage?: Usage): number {
  const total = Number(usage?.totalUses)
  if (Number.isFinite(total) && total > 0) return total
  const count = Number(usage?.count)
  return Number.isFinite(count) && count > 0 ? count : 0
}

export function buildUsersCsv(users: readonly UserCsvRecord[]): string {
  const rows: Array<Array<string | number>> = [[
    'User ID', 'First name', 'Last name', 'Display name', 'Email', 'Phone', 'Location', 'Job title',
    'Platform', 'Status', 'Premium', 'Premium interval', 'Premium expiry (UTC)', 'Joined (UTC)',
    'Last login (UTC)', 'CV created', 'First CV created (UTC)', 'Saved jobs',
    'CV optimization uses', 'CV optimization last used (UTC)', 'ATS checks', 'ATS last used (UTC)',
    'Cover letter uses', 'Cover letter last used (UTC)',
  ]]
  for (const user of users) {
    const device = user.deviceType?.trim().toLowerCase()
    const platform = device === 'web' ? 'Web' : ['mobile', 'app', 'ios', 'android'].includes(device || '') ? 'Mobile' : 'Unknown'
    rows.push([
      user.uid || user.id, user.firstName || '', user.lastName || '', user.displayName || '',
      user.email || '', user.phone || '', user.location || '', user.jobTitle || '', platform,
      user.active === false ? 'Inactive' : 'Active', hasPremiumAccess(user) ? 'Yes' : 'No',
      user.premiumInterval || '', csvDate(user.premiumExpiry), csvDate(user.createdAt), csvDate(user.lastLoginAt),
      user.hasBuiltCv === true ? 'Yes' : 'Not recorded', csvDate(user.firstCvCreatedAt), user.wishlistedJobs?.length || 0,
      uses(user.toolUsage?.cvOptimizer), csvDate(user.toolUsage?.cvOptimizer?.lastUsedAt),
      uses(user.toolUsage?.atsChecker), csvDate(user.toolUsage?.atsChecker?.lastUsedAt),
      uses(user.toolUsage?.coverLetter), csvDate(user.toolUsage?.coverLetter?.lastUsedAt),
    ])
  }
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
