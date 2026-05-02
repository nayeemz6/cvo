export class ApiError extends Error {
  status: number
  data: unknown

  constructor(message: string, status: number, data: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

export function safeParsePossibleJson<T = unknown>(value: unknown): T | unknown {
  if (typeof value !== 'string') {
    return value
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return value
  }

  try {
    return JSON.parse(trimmed) as T
  } catch {
    return value
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function extractValidationMessages(detail: unknown) {
  if (typeof detail === 'string' && detail.trim()) {
    return [detail.trim()]
  }

  if (Array.isArray(detail) && detail.every((item) => typeof item === 'string')) {
    return detail.map((item) => item.trim()).filter(Boolean)
  }

  if (!Array.isArray(detail)) {
    return []
  }

  return detail
    .map((item) => {
      if (!isRecord(item)) {
        return null
      }

      const loc = Array.isArray(item.loc)
        ? item.loc
            .filter((segment) => segment !== 'body')
            .map((segment) => String(segment))
            .join(' ')
        : ''
      const message = typeof item.msg === 'string' ? item.msg : 'Invalid input.'

      return loc ? `${loc}: ${message}` : message
    })
    .filter((message): message is string => Boolean(message))
}

export function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (typeof error.data === 'string' && error.data.trim()) {
      return error.data.trim()
    }

    if (isRecord(error.data)) {
      const validationMessages = extractValidationMessages(error.data.detail)

      if (validationMessages.length > 0) {
        return validationMessages.join(' ')
      }

      if (typeof error.data.message === 'string') {
        return error.data.message
      }

      if (typeof error.data.error === 'string') {
        return error.data.error
      }

      if (typeof error.data.detail === 'string' && error.data.detail.trim()) {
        return error.data.detail.trim()
      }
    }

    return error.message
  }

  if (error instanceof Error) {
    return error.message
  }

  if (typeof error === 'string') {
    return error
  }

  return 'Something went wrong. Please try again.'
}

export function unwrapEnvelopeData<T>(value: unknown): T {
  if (isRecord(value) && 'data' in value) {
    return safeParsePossibleJson<T>(value.data) as T
  }

  return value as T
}
