import { NextRequest, NextResponse } from 'next/server'

type RateLimitConfig = {
  maxRequests: number
  windowMs: number
}

type RateLimitEntry = {
  count: number
  resetAt: number
}

type UploadedFileValidationOptions = {
  allowedMimeTypes: Set<string>
  allowedExtensions: Set<string>
  maxBytes: number
  fieldName?: string
}

const rateLimitStore = globalThis.__cvoptimizerRateLimitStore || new Map<string, RateLimitEntry>()

if (!globalThis.__cvoptimizerRateLimitStore) {
  globalThis.__cvoptimizerRateLimitStore = rateLimitStore
}

declare global {
  // eslint-disable-next-line no-var
  var __cvoptimizerRateLimitStore: Map<string, RateLimitEntry> | undefined
}

function getClientIp(request: NextRequest) {
  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    return forwardedFor.split(',')[0]?.trim() || 'unknown'
  }

  return request.headers.get('x-real-ip')?.trim() || 'unknown'
}

function getFileExtension(filename: string) {
  const normalized = filename.trim().toLowerCase()
  const dotIndex = normalized.lastIndexOf('.')
  return dotIndex >= 0 ? normalized.slice(dotIndex) : ''
}

export function createRateLimitKey(request: NextRequest, scope: string) {
  return `${scope}:${getClientIp(request)}`
}

export function enforceRateLimit(key: string, config: RateLimitConfig) {
  const now = Date.now()
  const current = rateLimitStore.get(key)

  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, {
      count: 1,
      resetAt: now + config.windowMs,
    })
    return null
  }

  if (current.count >= config.maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    return NextResponse.json(
      {
        message: 'Too many requests. Please wait and try again.',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSeconds),
        },
      }
    )
  }

  current.count += 1
  rateLimitStore.set(key, current)
  return null
}

export function validateContentLength(request: NextRequest, maxBytes: number) {
  const rawContentLength = request.headers.get('content-length')
  const contentLength = rawContentLength ? Number(rawContentLength) : Number.NaN

  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return NextResponse.json(
      {
        message: `Request is too large. Maximum allowed size is ${Math.floor(maxBytes / (1024 * 1024))} MB.`,
      },
      { status: 413 }
    )
  }

  return null
}

export function validateUploadedFile(
  file: File,
  options: UploadedFileValidationOptions
) {
  if (file.size <= 0) {
    return `${options.fieldName || 'File'} is empty.`
  }

  if (file.size > options.maxBytes) {
    return `${options.fieldName || 'File'} is too large. Maximum allowed size is ${Math.floor(
      options.maxBytes / (1024 * 1024)
    )} MB.`
  }

  const extension = getFileExtension(file.name)

  if (!options.allowedExtensions.has(extension)) {
    return `${options.fieldName || 'File'} type is not allowed.`
  }

  if (!options.allowedMimeTypes.has(file.type)) {
    return `${options.fieldName || 'File'} MIME type is not allowed.`
  }

  return null
}

export const BLOG_IMAGE_ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

export const BLOG_IMAGE_ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif'])
export const BLOG_IMAGE_MAX_BYTES = 8 * 1024 * 1024

export const CV_ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])

export const CV_ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx'])
export const CV_UPLOAD_MAX_BYTES = 10 * 1024 * 1024

export const ALLOWED_ADMIN_IMAGE_FOLDERS = new Set([
  'blog-images/content',
  'blog-images/featured',
])
