import { CLIENT_PLATFORM, CLIENT_PLATFORM_HEADER, apiRequest, buildApiUrl } from '@/lib/api-client'
import { ApiError, getErrorMessage, safeParsePossibleJson } from '@/lib/api-utils'
import { auth } from '@/lib/firebase'
import { unwrapEnvelopeData } from '@/lib/api-utils'

export type BuildCvStatus = 'draft' | 'complete' | 'archived'
export type ToneType = 'formal' | 'confident' | 'concise'
export type TemplateId = string
export type ThemeType = 'professional' | 'minimal' | 'creative'
export type PageLimitMode = 'strict_one_page' | 'flexible_two_page' | 'no_limit'
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship' | 'freelance' | 'temporary'
export type AISuggestionType =
  | 'skills'
  | 'experience_bullets'
  | 'technologies'
  | 'education_bullets'
  | 'education_details'
  | 'summary'
  | 'custom'

export interface BuildCvTargetData {
  target_role?: string | null
  target_industry?: string | null
  summary?: string | null
  tone?: ToneType
}

export interface BuildCvPersonalInfoData {
  full_name?: string | null
  email?: string | null
  phone?: string | null
  location?: string | null
  linkedin?: string | null
  github?: string | null
  portfolio?: string | null
}

export interface BuildCvPreferencesData {
  template_id?: TemplateId
  theme?: ThemeType
  page_limit_mode?: PageLimitMode
  include_photo?: boolean
  cv_mode?: 'tech' | 'general'
}

export interface BuildCvWorkExperienceItem {
  id: string
  company?: string | null
  role?: string | null
  location?: string | null
  start_date?: string | null
  end_date?: string | null
  is_current?: boolean
  employment_type?: EmploymentType
  bullets?: string[]
  technologies?: string[]
}

export interface BuildCvEducationItem {
  id: string
  institution?: string | null
  degree?: string | null
  field?: string | null
  start_date?: string | null
  end_date?: string | null
  grade?: string | null
  details?: string | null
}

export interface BuildCvSkillsData {
  skills?: string[]
}

export interface BuildCvProjectItem {
  id: string
  name?: string | null
  role?: string | null
  description?: string | null
  link?: string | null
  technologies?: string[]
}

export interface BuildCvCertificationItem {
  id: string
  name?: string | null
  issuer?: string | null
  issue_date?: string | null
  expiry_date?: string | null
  credential_id?: string | null
  credential_url?: string | null
  notes?: string | null
}

export interface BuildCvAdditionalSectionItem {
  id: string
  title: string
  content?: string | null
}

export interface BuildCvExportOptionsData {
  template_id?: TemplateId
  theme?: ThemeType
  page_limit_mode?: PageLimitMode
}

export interface BuildCvRequest {
  version_name?: string | null
  status?: BuildCvStatus
  target?: BuildCvTargetData
  personal_info?: BuildCvPersonalInfoData
  preferences?: BuildCvPreferencesData
  work_experience?: BuildCvWorkExperienceItem[]
  education?: BuildCvEducationItem[]
  skills?: BuildCvSkillsData
  projects?: BuildCvProjectItem[]
  certifications?: BuildCvCertificationItem[]
  additional_sections?: BuildCvAdditionalSectionItem[]
  ai_metadata?: Record<string, unknown>
  export_options?: BuildCvExportOptionsData
}

export interface BuildCvEnvelopeResponse<T = unknown> {
  success?: boolean
  message: string
  data?: T
}

function unwrapBuildCvResponse<T>(response: BuildCvEnvelopeResponse<T> | T) {
  return unwrapEnvelopeData<T>(response)
}

function readRecord(value: unknown) {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function sanitizeFilenamePart(value: string) {
  return value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildCvDownloadFilename(value: unknown, cvId: string) {
  const record = readRecord(value) || {}
  const personalInfo = readRecord(record.personal_info) || {}
  const target = readRecord(record.target) || {}
  const baseName =
    sanitizeFilenamePart(readString(record.version_name)) ||
    sanitizeFilenamePart(readString(personalInfo.full_name)) ||
    sanitizeFilenamePart(readString(target.target_role)) ||
    `cv-${cvId}`

  return `${baseName}.pdf`
}

export async function createBuildCv(payload: BuildCvRequest) {
  const response = await apiRequest<BuildCvEnvelopeResponse>('/api/build-cv', {
    method: 'POST',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function listBuildCvs() {
  const response = await apiRequest<BuildCvEnvelopeResponse>('/api/build-cv')
  return unwrapBuildCvResponse(response)
}

export async function getBuildCv(cvId: string) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}`)
  return unwrapBuildCvResponse(response)
}

export async function replaceBuildCv(cvId: string, payload: BuildCvRequest) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}`, {
    method: 'PUT',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function deleteBuildCv(cvId: string) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}`, {
    method: 'DELETE',
  })

  return unwrapBuildCvResponse(response)
}

export async function patchPersonalInfo(cvId: string, payload: BuildCvPersonalInfoData) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/personal-info`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function patchTarget(cvId: string, payload: BuildCvTargetData) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/target`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function patchPreferences(cvId: string, payload: BuildCvPreferencesData) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/preferences`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function patchSkills(cvId: string, payload: BuildCvSkillsData) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/skills`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function addWorkExperience(cvId: string, payload: Omit<BuildCvWorkExperienceItem, 'id'>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/work-experience`, {
    method: 'POST',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function updateWorkExperience(cvId: string, experienceId: string, payload: Partial<BuildCvWorkExperienceItem>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/work-experience/${experienceId}`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function deleteWorkExperience(cvId: string, experienceId: string) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/work-experience/${experienceId}`, {
    method: 'DELETE',
  })

  return unwrapBuildCvResponse(response)
}

export async function addEducation(cvId: string, payload: Omit<BuildCvEducationItem, 'id'>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/education`, {
    method: 'POST',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function updateEducation(cvId: string, educationId: string, payload: Partial<BuildCvEducationItem>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/education/${educationId}`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function deleteEducation(cvId: string, educationId: string) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/education/${educationId}`, {
    method: 'DELETE',
  })

  return unwrapBuildCvResponse(response)
}

export async function addProject(cvId: string, payload: Omit<BuildCvProjectItem, 'id'>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/projects`, {
    method: 'POST',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function updateProject(cvId: string, projectId: string, payload: Partial<BuildCvProjectItem>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/projects/${projectId}`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function deleteProject(cvId: string, projectId: string) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/projects/${projectId}`, {
    method: 'DELETE',
  })

  return unwrapBuildCvResponse(response)
}

export async function addCertification(cvId: string, payload: Omit<BuildCvCertificationItem, 'id'>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/certifications`, {
    method: 'POST',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function updateCertification(cvId: string, certificationId: string, payload: Partial<BuildCvCertificationItem>) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/certifications/${certificationId}`, {
    method: 'PATCH',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function deleteCertification(cvId: string, certificationId: string) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/certifications/${certificationId}`, {
    method: 'DELETE',
  })

  return unwrapBuildCvResponse(response)
}

export async function aiGenerateSummary(cvId: string, payload?: { job_description?: string | null; tone?: ToneType }) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/generate-summary`, {
    method: 'POST',
    body: payload || {},
  })

  return unwrapBuildCvResponse(response)
}

export async function aiRewriteExperience(cvId: string, payload?: { experience_id?: string | null; target_role?: string | null }) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/rewrite-experience`, {
    method: 'POST',
    body: payload || {},
  })

  return unwrapBuildCvResponse(response)
}

export async function aiSuggestSkills(cvId: string, payload?: { job_description?: string | null; max_skills?: number }) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/suggest-skills`, {
    method: 'POST',
    body: payload || {},
  })

  return unwrapBuildCvResponse(response)
}

export async function aiDetectGaps(cvId: string, payload?: { job_description?: string | null }) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/detect-gaps`, {
    method: 'POST',
    body: payload || {},
  })

  return unwrapBuildCvResponse(response)
}

export async function aiReview(cvId: string, payload?: { job_description?: string | null }) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/review`, {
    method: 'POST',
    body: payload || {},
  })

  return unwrapBuildCvResponse(response)
}

export async function aiTargetRole(cvId: string, payload?: { desired_role?: string | null; job_description?: string | null }) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/target-role`, {
    method: 'POST',
    body: payload || {},
  })

  return unwrapBuildCvResponse(response)
}

export async function aiGenerateSuggestion(
  cvId: string,
  payload: {
    suggestion_type: AISuggestionType
    prompt: string
    section_id?: string
    job_description?: string | null
    tone?: ToneType | null
    max_items?: number
    context?: Record<string, unknown>
    draft_cv?: Record<string, unknown> | null
    save_to_cv?: boolean
    save_field?: string | null
  }
) {
  const response = await apiRequest<BuildCvEnvelopeResponse>(`/api/build-cv/${cvId}/ai/generate-suggestion`, {
    method: 'POST',
    body: payload,
  })

  return unwrapBuildCvResponse(response)
}

export async function getPreviewHtml(cvId: string, templateId?: TemplateId) {
  const query = templateId ? `?template_id=${templateId}` : ''
  return apiRequest<string>(`/api/build-cv/${cvId}/preview-html${query}`)
}

export async function downloadBuildCv(cvId: string, templateId?: TemplateId) {
  const query = new URLSearchParams()

  if (templateId) {
    query.set('template_id', templateId)
  }

  const currentUser = auth.currentUser
  const headers = new Headers()
  headers.set(CLIENT_PLATFORM_HEADER, CLIENT_PLATFORM)

  if (currentUser) {
    const token = await currentUser.getIdToken()

    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  const response = await fetch(buildApiUrl(`/api/build-cv/${cvId}/export/pdf?${query.toString()}`), {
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
  let filename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1].replace(/"/g, '')) : ''

  if (!filename) {
    try {
      const draft = await getBuildCv(cvId)
      filename = buildCvDownloadFilename(draft, cvId)
    } catch {
      filename = `cv-${cvId}.pdf`
    }
  }

  return { mode: 'blob' as const, blob, filename }
}
