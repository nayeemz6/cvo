import { auth } from '@/lib/firebase'
import { CLIENT_PLATFORM, CLIENT_PLATFORM_HEADER, apiRequest, buildApiUrl } from '@/lib/api-client'
import { ApiError, getErrorMessage, safeParsePossibleJson, unwrapEnvelopeData } from '@/lib/api-utils'

export interface CoverLetterRequest {
  cvText: string
  jobDescription: string
  tone?: 'formal' | 'confident' | 'concise'
  length?: 'short' | 'standard' | 'detailed'
  fullName?: string
}

export interface CoverLetterResponse {
  id?: string | null
  cover_letter: string
  target_role?: string | null
  company_name?: string | null
  generated_at?: string | null
}

export function generateCoverLetter(payload: CoverLetterRequest) {
  return apiRequest<CoverLetterResponse>('/api/cover-letter/generate', {
    method: 'POST',
    body: {
      cv_text: payload.cvText,
      job_description: payload.jobDescription,
      tone: payload.tone || 'formal',
      length: payload.length || 'standard',
      full_name: payload.fullName || null,
    },
  })
}

export interface CoverLetterHistoryItem {
  id: string
  coverLetter: string
  createdAt?: string | null
  title?: string
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readRecordArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => readRecord(item)).filter((item): item is Record<string, unknown> => Boolean(item))
    : []
}

function getDownloadHeaders() {
  const headers = new Headers()
  headers.set(CLIENT_PLATFORM_HEADER, CLIENT_PLATFORM)

  return Promise.resolve(auth.currentUser?.getIdToken()).then((token) => {
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }

    return headers
  })
}

function unwrapCoverLetterResponse<T>(response: T | { data?: unknown }) {
  return unwrapEnvelopeData<T>(response)
}

function normalizeHistoryItem(record: Record<string, unknown>): CoverLetterHistoryItem | null {
  const id = readString(record.id) || readString(record.item_id)

  if (!id) {
    return null
  }

  return {
    id,
    coverLetter:
      readString(record.cover_letter) ||
      readString(record.coverLetter) ||
      readString(record.content) ||
      readString(record.text),
    createdAt: readString(record.created_at) || readString(record.updated_at) || null,
    title: readString(record.title) || undefined,
  }
}

export async function getCoverLetterHistory() {
  const response = await apiRequest<unknown>('/api/cover-letter/history')
  const unwrapped = unwrapCoverLetterResponse<unknown>(response)
  const root = readRecord(unwrapped) || {}
  const candidates = [
    ...readRecordArray(unwrapped),
    ...readRecordArray(root.items),
    ...readRecordArray(root.history),
    ...readRecordArray(root.results),
    ...readRecordArray(root.cover_letters),
  ]

  return candidates
    .map((item) => normalizeHistoryItem(item))
    .filter((item): item is CoverLetterHistoryItem => Boolean(item))
}

export async function getCoverLetterPreviewHtml(itemId: string, templateId = 'default') {
  const headers = await getDownloadHeaders()
  const query = new URLSearchParams({ template_id: templateId })
  const response = await fetch(buildApiUrl(`/api/cover-letter/history/${encodeURIComponent(itemId)}/preview-html?${query.toString()}`), {
    method: 'GET',
    headers,
    cache: 'no-store',
  })

  if (!response.ok) {
    const errorText = await response.text()
    const parsedData = errorText ? safeParsePossibleJson(errorText) : null
    const message =
      parsedData && typeof parsedData === 'object' && parsedData !== null
        ? getErrorMessage(new ApiError(`Request failed with status ${response.status}.`, response.status, parsedData))
        : `Request failed with status ${response.status}.`

    throw new Error(message)
  }

  return response.text()
}

export async function downloadCoverLetterPdf(itemId: string, templateId = 'default') {
  const headers = await getDownloadHeaders()
  headers.set('Content-Type', 'application/json')

  const response = await fetch(buildApiUrl(`/api/cover-letter/history/${encodeURIComponent(itemId)}/export/pdf`), {
    method: 'POST',
    headers,
    body: JSON.stringify({ template_id: templateId }),
    cache: 'no-store',
  })

  if (!response.ok) {
    const errorText = await response.text()
    const parsedData = errorText ? safeParsePossibleJson(errorText) : null
    const message =
      parsedData && typeof parsedData === 'object' && parsedData !== null
        ? getErrorMessage(new ApiError(`Request failed with status ${response.status}.`, response.status, parsedData))
        : `Request failed with status ${response.status}.`

    throw new Error(message)
  }

  const contentType = response.headers.get('content-type') || ''
  const contentDisposition = response.headers.get('content-disposition') || ''

  if (contentType.includes('application/json')) {
    const payload = await response.json()

    if (typeof payload === 'string' && payload.trim()) {
      return { mode: 'url' as const, url: payload.trim() }
    }

    if (payload && typeof payload === 'object' && 'url' in payload && typeof (payload as { url?: unknown }).url === 'string') {
      return { mode: 'url' as const, url: (payload as { url: string }).url }
    }
  }

  const blob = await response.blob()
  const filenameMatch = /filename\*?=(?:UTF-8''|")?([^\";]+)/i.exec(contentDisposition)
  const filename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1].replace(/"/g, '')) : 'cover-letter.pdf'

  return { mode: 'blob' as const, blob, filename }
}
