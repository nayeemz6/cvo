import { getErrorMessage } from '@/lib/api-utils'

function normalize(value: string) {
  return value.trim().toLowerCase()
}

export function normalizeWebToolErrorMessage(error: unknown, fallback: string) {
  const message = getErrorMessage(error)
  const normalized = normalize(message)

  if (normalized.includes('point')) {
    return fallback
  }

  return message
}
