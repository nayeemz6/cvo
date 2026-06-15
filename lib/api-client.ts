import { auth } from '@/lib/firebase'
import { ApiError, getErrorMessage, safeParsePossibleJson } from '@/lib/api-utils'

export const CLIENT_PLATFORM_HEADER = 'X-Client-Platform'
export const CLIENT_PLATFORM = 'web'

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_MAIN_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'https://cvoptimizer-api-108474676147.us-central1.run.app'

const LOCAL_API_PREFIXES = [
  '/api/admin/analytics',
  '/api/admin/contact-smtp',
  '/api/admin/contact-submissions/',
  '/api/admin/uploads/',
  '/api/admin/users',
]

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

interface ApiRequestOptions {
  method?: HttpMethod
  body?: BodyInit | FormData | unknown
  headers?: HeadersInit
  rawToken?: boolean
  auth?: boolean
  cache?: RequestCache
}

async function getAuthorizationHeader(rawToken = false, forceRefresh = false) {
  const currentUser = auth.currentUser

  if (!currentUser) {
    return undefined
  }

  const token = await currentUser.getIdToken(forceRefresh)

  if (!token) {
    return undefined
  }

  return rawToken ? token : `Bearer ${token}`
}

async function performRequest(requestUrl: string, options: RequestInit) {
  try {
    return await fetch(requestUrl, options)
  } catch (error) {
    throw new ApiError(
      getErrorMessage(error) === 'Failed to fetch'
        ? 'Unable to reach the CV service right now. Please make sure the backend API is running and reachable.'
        : getErrorMessage(error),
      0,
      null
    )
  }
}

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== 'undefined' && value instanceof FormData
}

function isBodyInit(value: unknown): value is BodyInit {
  return (
    typeof value === 'string' ||
    value instanceof Blob ||
    value instanceof URLSearchParams ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  )
}

export function buildApiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) {
    return path
  }

  if (LOCAL_API_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return path
  }

  if (
    path.startsWith('/api/backend/') ||
    path.startsWith('/api/public/')
  ) {
    return path
  }

  if (path.startsWith('/api/')) {
    return `/api/backend${path}`
  }

  return `${API_BASE_URL.replace(/\/$/, '')}${path}`
}

function normalizeBody(body: ApiRequestOptions['body'], headers: Headers) {
  if (body === undefined) {
    return undefined
  }

  if (isFormData(body)) {
    return body
  }

  if (isBodyInit(body)) {
    return body
  }

  headers.set('Content-Type', 'application/json')
  return JSON.stringify(body)
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}) {
  const baseHeaders = new Headers(options.headers)
  baseHeaders.set(CLIENT_PLATFORM_HEADER, CLIENT_PLATFORM)
  let authorizationHeader: string | undefined

  if (options.auth !== false) {
    authorizationHeader = await getAuthorizationHeader(options.rawToken)

    if (authorizationHeader) {
      baseHeaders.set('Authorization', authorizationHeader)
    }
  }

  const requestUrl = buildApiUrl(path)
  const requestOptions: RequestInit = {
    method: options.method || 'GET',
    headers: baseHeaders,
    body: normalizeBody(options.body, baseHeaders),
    cache: options.cache || 'no-store',
  }

  let response = await performRequest(requestUrl, requestOptions)

  if (
    response.status === 401 &&
    options.auth !== false &&
    authorizationHeader
  ) {
    const refreshedAuthorization = await getAuthorizationHeader(options.rawToken, true)

    if (refreshedAuthorization && refreshedAuthorization !== authorizationHeader) {
      const retryHeaders = new Headers(options.headers)
      retryHeaders.set(CLIENT_PLATFORM_HEADER, CLIENT_PLATFORM)
      retryHeaders.set('Authorization', refreshedAuthorization)

      const retryOptions: RequestInit = {
        ...requestOptions,
        headers: retryHeaders,
      }

      response = await performRequest(requestUrl, retryOptions)
    }
  }

  const responseText = await response.text()
  const parsedData = responseText ? safeParsePossibleJson(responseText) : null

  if (!response.ok) {
    const message =
      typeof parsedData === 'string' && parsedData.trim()
        ? parsedData.trim()
        : parsedData && typeof parsedData === 'object' && parsedData !== null
        ? getErrorMessage(new ApiError(`Request failed with status ${response.status}.`, response.status, parsedData))
        : `Request failed with status ${response.status}.`

    throw new ApiError(message, response.status, parsedData)
  }

  return parsedData as T
}
