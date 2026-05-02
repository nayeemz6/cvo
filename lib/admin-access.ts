const DEFAULT_OWNER_EMAILS = ['nexanestltd4@gmail.com'] as const

function parseOwnerAdminEmails(rawValue?: string | null) {
  const configuredEmails = (rawValue || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)

  const emails = configuredEmails.length > 0 ? configuredEmails : [...DEFAULT_OWNER_EMAILS]
  return Array.from(new Set(emails))
}

export function normalizeEmail(email?: string | null) {
  return (email || '').trim().toLowerCase()
}

export function getOwnerAdminEmails() {
  return parseOwnerAdminEmails(process.env.NEXT_PUBLIC_OWNER_ADMIN_EMAILS || process.env.OWNER_ADMIN_EMAILS)
}

export function isOwnerAdminEmail(email?: string | null) {
  const normalizedEmail = normalizeEmail(email)

  if (!normalizedEmail) {
    return false
  }

  return getOwnerAdminEmails().includes(normalizedEmail)
}

export function hasAdminAccess(input?: {
  claims?: Record<string, unknown> | null
  email?: string | null
}) {
  const claims = input?.claims || {}
  const hasAdminClaim = claims.admin === true || claims.role === 'admin'

  if (hasAdminClaim) {
    return true
  }

  return isOwnerAdminEmail(input?.email)
}

export function isProtectedAdminAccount(email?: string | null) {
  return isOwnerAdminEmail(email)
}
