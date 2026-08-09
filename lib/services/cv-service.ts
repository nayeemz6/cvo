import { auth } from '@/lib/firebase'
import { CLIENT_PLATFORM, CLIENT_PLATFORM_HEADER, apiRequest, buildApiUrl } from '@/lib/api-client'
import { ApiError, getErrorMessage, safeParsePossibleJson, unwrapEnvelopeData } from '@/lib/api-utils'

export interface CVProcessResponse {
  optimized_cv_text: string
  structured_cv: Record<string, unknown>
  suggested_skills?: string[]
  improvements?: string[]
  confidence: number
}

export interface ATSResponse {
  score: number
  keyword_match_percentage: number
  matched_keywords: string[]
  missing_keywords: string[]
  suggestions: string[]
}

export interface ATSAnalysisResult {
  ats: ATSResponse
  normalized_cv: Record<string, unknown> | null
  job_analysis: Record<string, unknown> | null
  match_report: Record<string, unknown> | null
}

export type OptimizeRewriteTone = 'professional' | 'confident' | 'concise'
export type OptimizeRewriteStyle = 'ATS-safe' | 'balanced' | 'impact-focused'

export interface AnalyzeJobFitRequest {
  raw_cv_text?: string | null
  structured_cv?: Record<string, unknown> | null
  job_description: string
  target_role?: string | null
  options?: {
    strict_mode?: boolean
    include_suggestions?: boolean
    include_scores?: boolean
    include_keyword_gaps?: boolean
  }
}

export interface RewriteSectionsRequest {
  normalized_cv: Record<string, unknown>
  job_analysis: Record<string, unknown>
  match_report: Record<string, unknown>
  section_suggestions?: unknown[]
  selected_suggestion_ids?: string[]
  selected_targets?: unknown[]
  options?: {
    tone?: OptimizeRewriteTone
    style?: OptimizeRewriteStyle
    spelling?: 'uk' | 'us'
    max_length?: 'short' | 'medium' | 'expanded'
    preserve_brevity?: boolean
    strict_grounding?: boolean
  }
}

export interface ApplyRewritesRequest {
  normalized_cv: Record<string, unknown>
  accepted_rewrites?: Array<{
    rewrite_id: string
    suggestion_id?: string | null
    section: string
    target_item_id?: string | null
    target_bullet_index?: number | null
    rewritten: string
  }>
  merge_strategy?: 'replace' | 'merge'
}

export interface SaveOptimizeStateRequest {
  selected_suggestion_ids?: string[]
  accepted_rewrite_ids?: string[]
  rejected_rewrite_ids?: string[]
  edited_rewrites?: Record<string, string>
  final_template_id?: string | null
}

export interface ApiEnvelope<T = unknown> {
  success?: boolean
  message?: string
  data?: T
}

function unwrapCvResponse<T>(response: ApiEnvelope<T> | T) {
  return unwrapEnvelopeData<T>(response)
}

function clampPercentage(value: unknown) {
  const numeric = typeof value === 'number' ? value : Number(value)

  if (!Number.isFinite(numeric)) {
    return 0
  }

  return Math.max(0, Math.min(100, Math.round(numeric)))
}

function normalizeList(value: unknown): string[] {
  const parsed = safeParsePossibleJson(value)

  if (Array.isArray(parsed)) {
    return parsed
      .flatMap((item) => normalizeList(item))
      .filter(Boolean)
  }

  if (typeof parsed === 'string') {
    return parsed
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }

  const apiText = readApiText(parsed)
  if (apiText) {
    return [apiText]
  }

  return []
}

function readRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readRecordArray(value: unknown) {
  return (Array.isArray(value) ? value : [])
    .map((item) => readRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readApiText(value: unknown): string {
  const directText = readString(value)
  if (directText) {
    return directText
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }

  const record = readRecord(value)
  if (!record) {
    return ''
  }

  return (
    readApiText(record.value) ||
    readApiText(record.requirement) ||
    readApiText(record.keyword) ||
    readApiText(record.name) ||
    readApiText(record.title) ||
    readApiText(record.term) ||
    readApiText(record.text) ||
    readApiText(record.notes)
  )
}

function pickFirstString(...values: unknown[]) {
  for (const value of values) {
    const candidate = readApiText(value)
    if (candidate) {
      return candidate
    }
  }

  return ''
}

function pickFirstRecord(...values: unknown[]) {
  for (const value of values) {
    const candidate = readRecord(value)
    if (candidate) {
      return candidate
    }
  }

  return null
}

function combineRecordArrays(...values: unknown[]) {
  return values.flatMap((value) => readRecordArray(value))
}

function pickFirstStringArray(...values: unknown[]) {
  for (const value of values) {
    const candidate = normalizeList(value)
    if (candidate.length > 0) {
      return candidate
    }
  }

  return []
}

function normalizeAnalysisPayload(value: unknown) {
  const record = readRecord(value) || {}
  const data = readRecord(record.data) || {}
  const root = Object.keys(data).length > 0 ? data : record
  const analysis = pickFirstRecord(root.analysis, root.phase1, root.job_fit_analysis) || {}

  return {
    normalized_cv: pickFirstRecord(root.normalized_cv, root.parsed_cv, analysis.normalized_cv, analysis.parsed_cv),
    job_analysis: pickFirstRecord(root.job_analysis, analysis.job_analysis, analysis.requirements, root.requirements),
    match_report: pickFirstRecord(root.match_report, analysis.match_report, root.report, analysis.report),
  }
}

function normalizeRequirementStrings(items: Record<string, unknown>[]) {
  return items
    .map((item) =>
      pickFirstString(
        item.value,
        item.requirement,
        item.keyword,
        item.name,
        item.title,
        item.term,
        item.text
      )
    )
    .filter(Boolean)
}

function dedupeStringList(items: string[]) {
  const seen = new Set<string>()

  return items.filter((item) => {
    const normalized = item.trim().toLowerCase()
    if (!normalized || seen.has(normalized)) {
      return false
    }

    seen.add(normalized)
    return true
  })
}

function isKeywordLikeRequirement(value: string) {
  const text = value.trim()
  if (!text) {
    return false
  }

  const wordCount = text.split(/\s+/).filter(Boolean).length
  const looksLikeSentence = /[.!?]\s|,\s/.test(text) && wordCount > 8

  return text.length <= 90 && wordCount <= 10 && !looksLikeSentence
}

export function extractCvTextContent(value: unknown) {
  const record = readRecord(value) || {}
  const data = readRecord(record.data) || {}

  return pickFirstString(
    record.text,
    record.raw_text,
    record.extracted_text,
    record.cv_text,
    record.content,
    data.text,
    data.raw_text,
    data.extracted_text,
    data.cv_text,
    data.content
  )
}

function flattenStructuredCv(value: unknown, lines: string[]) {
  if (value === null || value === undefined) {
    return
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const text = String(value).trim()
    if (text) {
      lines.push(text)
    }
    return
  }

  if (Array.isArray(value)) {
    value.forEach((item) => flattenStructuredCv(item, lines))
    return
  }

  if (typeof value === 'object') {
    Object.values(value as Record<string, unknown>).forEach((item) => flattenStructuredCv(item, lines))
  }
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

export function extractCvTextForAts(processed: CVProcessResponse) {
  const lines: string[] = []
  flattenStructuredCv(processed.structured_cv, lines)

  const structuredText = lines.join('\n').trim()
  return structuredText || processed.optimized_cv_text || ''
}

export function normalizeAtsResponse(value: ATSResponse) {
  return {
    score: clampPercentage(value?.score),
    keyword_match_percentage: clampPercentage(value?.keyword_match_percentage),
    matched_keywords: normalizeList(value?.matched_keywords),
    missing_keywords: normalizeList(value?.missing_keywords),
    suggestions: normalizeList(value?.suggestions),
  } satisfies ATSResponse
}

export function normalizeAtsResponseFromAnalysis(value: unknown): ATSAnalysisResult {
  const { normalized_cv, job_analysis, match_report } = normalizeAnalysisPayload(value)

  const matchedKeywords = dedupeStringList(
    normalizeRequirementStrings(
      combineRecordArrays(
        match_report?.matched_requirements,
        match_report?.strong_evidence,
        match_report?.partially_matched_requirements,
        job_analysis?.matched_requirements
      )
    ).filter(isKeywordLikeRequirement)
  )
  const missingKeywords = dedupeStringList(
    [
      ...normalizeList(match_report?.keyword_gaps),
      ...normalizeRequirementStrings(
        combineRecordArrays(match_report?.missing_requirements, job_analysis?.missing_requirements)
      ),
    ].filter(isKeywordLikeRequirement)
  )
  const suggestions = dedupeStringList([
    ...normalizeList(match_report?.high_priority_fixes),
    ...normalizeList(match_report?.quick_wins),
    ...normalizeList(match_report?.formatting_or_ats_flags),
    ...normalizeList(match_report?.recruiter_concerns),
  ])

  const fallbackSuggestions = pickFirstStringArray(
    match_report?.high_priority_fixes,
    match_report?.quick_wins,
    match_report?.formatting_or_ats_flags,
    match_report?.recruiter_concerns
  )

  return {
    ats: normalizeAtsResponse({
      score: clampPercentage(match_report?.overall_match_score ?? match_report?.ATS_score_estimate),
      keyword_match_percentage: clampPercentage(match_report?.keyword_match_score),
      matched_keywords: matchedKeywords,
      missing_keywords: missingKeywords,
      suggestions: suggestions.length > 0 ? suggestions : fallbackSuggestions,
    }),
    normalized_cv,
    job_analysis,
    match_report,
  }
}

export interface ProcessCvInput {
  file?: File | null
  cvData?: string
  jobDescription?: string
}

export function processCv(input: ProcessCvInput) {
  const formData = new FormData()

  if (input.file) {
    formData.append('file', input.file)
  }

  if (input.cvData) {
    formData.append('cv_data', input.cvData)
  }

  if (input.jobDescription) {
    formData.append('job_description', input.jobDescription)
  }

  return apiRequest<CVProcessResponse>('/api/cv/process', {
    method: 'POST',
    body: formData,
  })
}

export async function extractCvText(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/extract-text', {
    method: 'POST',
    body: formData,
  })

  return unwrapCvResponse(response)
}

export async function analyzeJobFit(payload: AnalyzeJobFitRequest) {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/analyze-job-fit', {
    method: 'POST',
    body: payload,
  })

  return unwrapCvResponse(response)
}

export async function analyzeAtsCompatibility(payload: AnalyzeJobFitRequest) {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/analyze-ats-fit', {
    method: 'POST',
    body: {
      ...payload,
      options: {
        strict_mode: payload.options?.strict_mode ?? true,
        include_suggestions: payload.options?.include_suggestions ?? true,
        include_scores: payload.options?.include_scores ?? true,
        include_keyword_gaps: payload.options?.include_keyword_gaps ?? true,
      },
    },
  })

  return normalizeAtsResponseFromAnalysis(unwrapCvResponse(response))
}

export async function rewriteSections(payload: RewriteSectionsRequest) {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/rewrite-sections', {
    method: 'POST',
    body: payload,
  })

  return unwrapCvResponse(response)
}

export async function applyRewrites(payload: ApplyRewritesRequest) {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/apply-rewrites', {
    method: 'POST',
    body: payload,
  })

  return unwrapCvResponse(response)
}

export async function getOptimizeHistory() {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/history')
  return unwrapCvResponse(response)
}

export async function saveOptimizeState(payload: SaveOptimizeStateRequest) {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/save-optimize-state', {
    method: 'POST',
    body: payload,
  })

  return unwrapCvResponse(response)
}

export async function clearOptimizeHistory() {
  const response = await apiRequest<ApiEnvelope | Record<string, unknown>>('/api/cv/history', {
    method: 'DELETE',
  })

  return unwrapCvResponse(response)
}

export function getFinalPreviewHtml(templateId?: string) {
  const query = new URLSearchParams()

  if (templateId) {
    query.set('template_id', templateId)
  }

  const suffix = query.toString() ? `?${query.toString()}` : ''
  return apiRequest<string>(`/api/cv/final-preview-html${suffix}`)
}

export async function downloadFinalOptimizedCvPdf(templateId?: string) {
  const query = new URLSearchParams()

  if (templateId) {
    query.set('template_id', templateId)
  }

  const headers = await getDownloadHeaders()
  const requestUrl = buildApiUrl(`/api/cv/final-export/pdf${query.toString() ? `?${query.toString()}` : ''}`)

  const response = await fetch(requestUrl, {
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

  const contentType = response.headers.get('content-type') || ''
  const contentDisposition = response.headers.get('content-disposition') || ''

  if (contentType.includes('application/json')) {
    const payload = await response.json()

    if (typeof payload === 'string' && payload.trim()) {
      return { mode: 'url' as const, url: payload.trim() }
    }

    if (
      payload &&
      typeof payload === 'object' &&
      'url' in payload &&
      typeof (payload as { url?: unknown }).url === 'string'
    ) {
      return { mode: 'url' as const, url: (payload as { url: string }).url }
    }
  }

  const blob = await response.blob()
  const filenameMatch = /filename\*?=(?:UTF-8''|")?([^\";]+)/i.exec(contentDisposition)
  const filename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1].replace(/"/g, '')) : 'optimized-cv.pdf'

  return { mode: 'blob' as const, blob, filename }
}
