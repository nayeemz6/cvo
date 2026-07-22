'use client'

import { useEffect, useMemo, useState } from 'react'
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Crown, Download, Eye, Loader2, Plus, Save, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { LoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { getErrorMessage } from '@/lib/api-utils'
import { getLastBuildCvId, setLastBuildCvId } from '@/lib/build-cv-cache'
import {
  DEFAULT_CV_TEMPLATES,
  getAccessibleCvTemplates,
  getEnabledCvTemplates,
  isCvTemplateAccessible,
  normalizeCvTemplateId,
  normalizeCvToolConfig,
  type CvTemplateOption,
} from '@/lib/cv-templates'
import {
  COVER_LETTER_TONE_OPTIONS,
  CV_MODE_OPTIONS,
  DEFAULT_TECH_SKILL_SUGGESTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  TARGET_INDUSTRY_OPTIONS,
  TARGET_ROLE_OPTIONS,
} from '@/lib/cv-builder-options'
import {
  aiGenerateSummary,
  aiGenerateSuggestion,
  aiReview,
  aiSuggestSkills,
  createBuildCv,
  downloadBuildCv,
  getBuildCv,
  getPreviewHtml,
  listBuildCvs,
  type BuildCvRequest,
  type EmploymentType,
  type PageLimitMode,
  replaceBuildCv,
  type TemplateId,
  type ThemeType,
  type ToneType,
} from '@/lib/services/build-cv-service'
import { db } from '@/lib/firebase'
import { openPdfEditHubWindow, sendPdfToPdfEditHub } from '@/lib/pdfedithub-handoff'
import { usePremium } from '@/lib/premium-context'
import { useUserAuth } from '@/lib/user-auth-context'

interface UserWorkExperience {
  id: string
  company: string
  role: string
  location: string
  startDate: string
  endDate: string
  isCurrent: boolean
  employmentType: string
  responsibilities: string
  technologies: string
}

interface UserEducation {
  id: string
  institution: string
  degree: string
  field: string
  location: string
  startDate: string
  endDate: string
  grade: string
  details: string
}

interface UserProject {
  id: string
  name: string
  role: string
  description: string
  link: string
  technologies: string
}

interface UserCertification {
  id: string
  name: string
  issuer: string
  issueDate: string
  expiryDate: string
  credentialId: string
  credentialUrl: string
  notes: string
}

interface UserAdditionalSection {
  id: string
  title: string
  content: string
}

interface UserCVForm {
  versionName: string
  targetRole: string
  targetIndustry: string
  tone: ToneType
  cvMode: 'tech' | 'general'
  summary: string
  fullName: string
  email: string
  phone: string
  location: string
  linkedin: string
  website: string
  portfolio: string
  templateId: TemplateId
  theme: ThemeType
  pageLimitMode: PageLimitMode
  includePhoto: boolean
  workExperience: UserWorkExperience[]
  education: UserEducation[]
  skills: string
  projects: UserProject[]
  certifications: UserCertification[]
  additionalSections: UserAdditionalSection[]
}

interface SavedDraftSummary {
  id: string
  label: string
  status: string
}

interface SavedDraftDetails {
  id: string
  label: string
  status: string
  templateId: TemplateId
}

interface AiDebugInfo {
  action: string
  message: string
  step: BuilderStepId
  cvId: string | null
  tone: ToneType
  cvMode: UserCVForm['cvMode']
  details?: unknown
}

const createId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

const createWorkExperience = (): UserWorkExperience => ({
  id: createId(),
  company: '',
  role: '',
  location: '',
  startDate: '',
  endDate: '',
  isCurrent: false,
  employmentType: 'full_time',
  responsibilities: '',
  technologies: '',
})

const createEducation = (): UserEducation => ({
  id: createId(),
  institution: '',
  degree: '',
  field: '',
  location: '',
  startDate: '',
  endDate: '',
  grade: '',
  details: '',
})

const createProject = (): UserProject => ({
  id: createId(),
  name: '',
  role: '',
  description: '',
  link: '',
  technologies: '',
})

const createCertification = (): UserCertification => ({
  id: createId(),
  name: '',
  issuer: '',
  issueDate: '',
  expiryDate: '',
  credentialId: '',
  credentialUrl: '',
  notes: '',
})

const createAdditionalSection = (): UserAdditionalSection => ({
  id: createId(),
  title: '',
  content: '',
})

const defaultForm: UserCVForm = {
  versionName: '',
  targetRole: '',
  targetIndustry: '',
  tone: 'formal',
  cvMode: 'tech',
  summary: '',
  fullName: '',
  email: '',
  phone: '',
  location: '',
  linkedin: '',
  website: '',
  portfolio: '',
  templateId: DEFAULT_CV_TEMPLATES[0].id,
  theme: 'professional',
  pageLimitMode: 'flexible_two_page',
  includePhoto: false,
  workExperience: [createWorkExperience()],
  education: [createEducation()],
  skills: '',
  projects: [createProject()],
  certifications: [createCertification()],
  additionalSections: [],
}

const baseBuilderSteps = [
  { id: 'defaults', label: 'Profile' },
  { id: 'experience', label: 'Experience' },
  { id: 'education', label: 'Education' },
  { id: 'projects', label: 'Projects' },
  { id: 'certifications', label: 'Certifications' },
  { id: 'additional', label: 'Additional' },
  { id: 'skills', label: 'Skills' },
  { id: 'summary', label: 'Summary' },
  { id: 'save', label: 'Save & Preview' },
] as const

type BuilderStepId = (typeof baseBuilderSteps)[number]['id']

const splitLines = (value: string) =>
  value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)

function updateEducationIdentityField(
  entry: UserEducation,
  field: 'institution' | 'degree' | 'field',
  value: string
): UserEducation {
  if (entry[field] === value) {
    return entry
  }

  return {
    ...entry,
    [field]: value,
    details: '',
  }
}

const isCertificationEmpty = (item: UserCertification) =>
  !item.name.trim() &&
  !item.issuer.trim() &&
  !item.issueDate.trim() &&
  !item.expiryDate.trim() &&
  !item.credentialId.trim() &&
  !item.credentialUrl.trim() &&
  !item.notes.trim()

const hasCompletedExperience = (items: UserWorkExperience[]) =>
  items.some(
    (item) =>
      Boolean(item.company.trim()) &&
      Boolean(item.role.trim()) &&
      (Boolean(item.startDate.trim()) || item.isCurrent) &&
      (Boolean(item.endDate.trim()) || item.isCurrent) &&
      splitLines(item.responsibilities).length > 0
  )

const hasCompletedEducation = (items: UserEducation[]) =>
  items.some(
    (item) =>
      Boolean(item.institution.trim()) &&
      Boolean(item.degree.trim()) &&
      Boolean(item.field.trim()) &&
      Boolean(item.startDate.trim()) &&
      Boolean(item.endDate.trim())
  )

function normalizeSavedDrafts(value: unknown): SavedDraftSummary[] {
  const looksLikeSingleDraft =
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (typeof (value as { id?: unknown }).id === 'string' ||
      typeof (value as { version_name?: unknown }).version_name === 'string' ||
      typeof (value as { user_id?: unknown }).user_id === 'string' ||
      typeof (value as { status?: unknown }).status === 'string')

  const candidates = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? [
          ...(Array.isArray((value as { items?: unknown[] }).items) ? (value as { items: unknown[] }).items : []),
          ...(Array.isArray((value as { results?: unknown[] }).results) ? (value as { results: unknown[] }).results : []),
          ...(Array.isArray((value as { build_cvs?: unknown[] }).build_cvs) ? (value as { build_cvs: unknown[] }).build_cvs : []),
          ...(Array.isArray((value as { cvs?: unknown[] }).cvs) ? (value as { cvs: unknown[] }).cvs : []),
          ...(looksLikeSingleDraft ? [value] : []),
        ]
      : []

  return candidates
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null
      }

      const record = item as Record<string, unknown>
      const id =
        typeof record.id === 'string'
          ? record.id
          : typeof record.cv_id === 'string'
            ? record.cv_id
            : null

      if (!id) {
        return null
      }

      const versionName =
        typeof record.version_name === 'string'
          ? record.version_name
          : typeof record.versionName === 'string'
            ? record.versionName
            : null
      const name =
        typeof record.full_name === 'string'
          ? record.full_name
          : typeof record.fullName === 'string'
            ? record.fullName
            : null
      const role =
        record.target && typeof record.target === 'object' && typeof (record.target as Record<string, unknown>).target_role === 'string'
          ? ((record.target as Record<string, unknown>).target_role as string)
          : null

      return {
        id,
        label: versionName || role || name || 'Your CV',
        status: typeof record.status === 'string' ? record.status : 'draft',
      }
    })
    .filter((item): item is SavedDraftSummary => Boolean(item))
}

function createLocalDraftSummary(form: UserCVForm, cvId: string): SavedDraftSummary {
  return {
    id: cvId,
    label: form.versionName.trim() || form.targetRole.trim() || form.fullName.trim() || 'Your CV',
    status: 'draft',
  }
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => readString(item)).filter(Boolean)
    : []
}

const BLOCKED_GENERIC_AI_PHRASES = [
  'experienced professional with background in multiple domains.',
  'experienced professional with background in multiple domains',
  'professional with background in multiple domains',
  'results-driven professional with experience in various industries',
  'motivated professional with a strong background',
]

function isBlockedGenericAiLine(value: string) {
  const normalized = value.trim().toLowerCase()

  if (!normalized) {
    return false
  }

  if (BLOCKED_GENERIC_AI_PHRASES.includes(normalized)) {
    return true
  }

  if (
    /^experienced professional with background in\b/.test(normalized) ||
    /^professional with background in\b/.test(normalized)
  ) {
    return true
  }

  if (
    normalized.includes('suggestion unavailable without ai') ||
    normalized.includes('provide groq api key') ||
    normalized.includes('for richer output')
  ) {
    return true
  }

  if (
    normalized.startsWith('candidate targeting ') ||
    normalized.includes('educational background includes') ||
    normalized.includes('core strengths include')
  ) {
    return true
  }

  return false
}

function stripBlockedGenericAiText(value: string) {
  const lines = value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !isBlockedGenericAiLine(line))

  return lines.join('\n').trim()
}

function normalizeEducationHeadingCandidate(value: string) {
  return value
    .toLowerCase()
    .replace(/[`*_:#.,()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function getScopedEducationDetails(
  dynamicEducationDetails: Record<string, unknown>,
  educationId: string
) {
  if (!educationId) {
    return ''
  }

  const metadata =
    dynamicEducationDetails.metadata && typeof dynamicEducationDetails.metadata === 'object'
      ? (dynamicEducationDetails.metadata as Record<string, unknown>)
      : {}
  const sectionId = readString(metadata.section_id)

  if (sectionId && sectionId !== educationId) {
    return ''
  }

  return readString(dynamicEducationDetails.content)
}

function sanitizeEducationDetailsText(value: string, education?: { degree?: string; field?: string }): string {
  if (isEducationJsonLikeText(value)) {
    const jsonStart = value.indexOf('{')

    if (jsonStart >= 0) {
      try {
        const extracted = extractGeneratedEducationDetails(JSON.parse(value.slice(jsonStart)))
        return extracted
          ? sanitizeEducationDetailsText(extracted, education)
          : ''
      } catch {
        return ''
      }
    }

    return ''
  }

  const degree = education?.degree?.trim() || ''
  const field = education?.field?.trim() || ''
  const headingCandidates = [
    [degree, field].filter(Boolean).join(', '),
    [degree, field].filter(Boolean).join(' - '),
    degree && field ? `${degree} in ${field}` : '',
    degree && field ? `${degree} of ${field}` : '',
    [degree, field].filter(Boolean).join(' '),
  ]
    .map(normalizeEducationHeadingCandidate)
    .filter(Boolean)

  const lines = stripBlockedGenericAiText(value)
    .split('\n')
    .map((line: string) => line.trim().replace(/^(?:[-*•]\s*)+/, '').trim())
    .filter(Boolean)
    .filter((line: string) => !/^```[\w-]*$/i.test(line))
    .filter(
      (line: string) =>
        !/^(here(?:'s| is) (?:the )?education details suggestion:?|education details suggestion:?|suggested education details:?)/i.test(
          line
        )
    )

  if (lines.length > 0) {
    const normalizedFirstLine = normalizeEducationHeadingCandidate(lines[0])

    if (headingCandidates.includes(normalizedFirstLine)) {
      lines.shift()
    }
  }

  return lines.join('\n').trim()
}

function sanitizeAiTextCandidate(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  return stripBlockedGenericAiText(value)
}

function parseEducationDetails(value: unknown) {
  const raw = sanitizeEducationDetailsText(readString(value))

  if (!raw) {
    return { location: '', details: '' }
  }

  const lines = raw.split('\n').map((line) => line.trim()).filter(Boolean)
  const locationLine = lines.find((line) => line.toLowerCase().startsWith('location:'))
  const location = locationLine ? locationLine.replace(/^location:\s*/i, '').trim() : ''
  const details = lines.filter((line) => line !== locationLine).join('\n')

  return { location, details }
}

function stripEducationLocationLines(value: string) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.toLowerCase().startsWith('location:'))
    .join('\n')
    .trim()
}

function normalizeEducationLocationInPreviewHtml(html: string) {
  return html
    .replace(/<(p|div|li|span)>\s*Location:\s*([^<]*)<\/\1>/gi, '')
    .replace(/(?:<br\s*\/?>\s*)?Location:\s*[^<]*(?=<br\s*\/?>|<\/p>|<\/div>|<\/li>|<\/span>|$)/gi, '')
    .replace(/\n\s*Location:\s*[^\n]*/gi, '')
    .replace(/(<br\s*\/?>\s*){2,}/gi, '<br />')
    .replace(/<(p|div|li|span)>\s*<\/\1>/gi, '')
}

function inferCvModeFromDraft(record: Record<string, unknown>): UserCVForm['cvMode'] {
  const preferences =
    record.preferences && typeof record.preferences === 'object'
      ? (record.preferences as Record<string, unknown>)
      : {}
  const explicitMode = readString(preferences.cv_mode)

  if (explicitMode === 'general' || explicitMode === 'tech') {
    return explicitMode
  }

  if (explicitMode === 'technology') {
    return 'tech'
  }

  const projects = Array.isArray(record.projects) ? record.projects : []
  const workExperience = Array.isArray(record.work_experience) ? record.work_experience : []
  const hasProjectContent = projects.length > 0
  const hasTechStacks = workExperience.some((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    return readStringArray(entry.technologies).length > 0
  })

  return hasProjectContent || hasTechStacks ? 'tech' : 'general'
}

function normalizeDraftToForm(value: unknown, currentForm: UserCVForm, templates: CvTemplateOption[]): UserCVForm {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const target =
    record.target && typeof record.target === 'object'
      ? (record.target as Record<string, unknown>)
      : {}
  const personalInfo =
    record.personal_info && typeof record.personal_info === 'object'
      ? (record.personal_info as Record<string, unknown>)
      : {}
  const preferences =
    record.preferences && typeof record.preferences === 'object'
      ? (record.preferences as Record<string, unknown>)
      : {}
  const exportOptions =
    record.export_options && typeof record.export_options === 'object'
      ? (record.export_options as Record<string, unknown>)
      : {}
  const workExperience = Array.isArray(record.work_experience) ? record.work_experience : []
  const education = Array.isArray(record.education) ? record.education : []
  const projects = Array.isArray(record.projects) ? record.projects : []
  const certifications = Array.isArray(record.certifications) ? record.certifications : []
  const additionalSections = Array.isArray(record.additional_sections) ? record.additional_sections : []
  const skills =
    record.skills && typeof record.skills === 'object'
      ? (record.skills as Record<string, unknown>)
      : {}
  const aiMetadata =
    record.ai_metadata && typeof record.ai_metadata === 'object'
      ? (record.ai_metadata as Record<string, unknown>)
      : {}
  const dynamicSummary =
    aiMetadata.dynamic_summary && typeof aiMetadata.dynamic_summary === 'object'
      ? (aiMetadata.dynamic_summary as Record<string, unknown>)
      : {}
  const dynamicSkills =
    aiMetadata.dynamic_skills && typeof aiMetadata.dynamic_skills === 'object'
      ? (aiMetadata.dynamic_skills as Record<string, unknown>)
      : {}
  const dynamicEducationDetails =
    aiMetadata.dynamic_education_details && typeof aiMetadata.dynamic_education_details === 'object'
      ? (aiMetadata.dynamic_education_details as Record<string, unknown>)
      : {}

  const normalizedWorkExperience = workExperience.map((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    const responsibilitiesText = stripBlockedGenericAiText(
      readStringArray(entry.ai_generated_bullets).join('\n') ||
        readStringArray(entry.responsibilities_raw).join('\n') ||
        readStringArray(entry.final_bullets).join('\n') ||
        readStringArray(entry.bullets).join('\n') ||
        readString(entry.responsibilities)
    )
    return {
      id: readString(entry.id) || createId(),
      company: readString(entry.company),
      role: readString(entry.role),
      location: readString(entry.location),
      startDate: readString(entry.start_date),
      endDate: readString(entry.end_date),
      isCurrent: Boolean(entry.is_current),
      employmentType: readString(entry.employment_type) || 'full_time',
      responsibilities: responsibilitiesText,
      technologies: readStringArray(entry.technologies).join('\n'),
    }
  })

  const normalizedEducation = education.map((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    const entryId = readString(entry.id) || createId()
    const detailsSource =
      entry.details_final ??
      entry.details_ai ??
      entry.details_raw ??
      entry.details ??
      getScopedEducationDetails(dynamicEducationDetails, entryId)
    const parsedDetails = parseEducationDetails(detailsSource)

    return {
      id: entryId,
      institution: readString(entry.institution),
      degree: readString(entry.degree),
      field: readString(entry.field),
      location: parsedDetails.location,
      startDate: readString(entry.start_date),
      endDate: readString(entry.end_date),
      grade: readString(entry.grade),
      details: parsedDetails.details,
    }
  })

  const normalizedProjects = projects.map((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    return {
      id: readString(entry.id) || createId(),
      name: readString(entry.name),
      role: readString(entry.role),
      description:
        readString(entry.description_final) ||
        readString(entry.description_ai) ||
        readString(entry.description_raw) ||
        readString(entry.description),
      link: readString(entry.link),
      technologies: readStringArray(entry.technologies).join('\n'),
    }
  })

  const normalizedCertifications = certifications.map((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    return {
      id: readString(entry.id) || createId(),
      name: readString(entry.name),
      issuer: readString(entry.issuer),
      issueDate: readString(entry.issue_date),
      expiryDate: readString(entry.expiry_date),
      credentialId: readString(entry.credential_id),
      credentialUrl: readString(entry.credential_url),
      notes: readString(entry.notes_final) || readString(entry.notes_ai) || readString(entry.notes_raw) || readString(entry.notes),
    }
  })

  const normalizedAdditionalSections = additionalSections.map((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    return {
      id: readString(entry.id) || createId(),
      title: readString(entry.title),
      content: readString(entry.content_final) || readString(entry.content_ai) || readString(entry.content_raw) || readString(entry.content),
    }
  })

  return {
    ...currentForm,
    versionName: readString(record.version_name),
    targetRole: readString(target.target_role) || currentForm.targetRole,
    targetIndustry: readString(target.target_industry) || currentForm.targetIndustry,
    tone: (readString(target.tone) as ToneType) || currentForm.tone,
    cvMode: inferCvModeFromDraft(record),
    summary:
      stripBlockedGenericAiText(
        readString(target.summary_final) ||
        readString(target.summary_ai) ||
        readString(target.summary_raw) ||
        readString(target.summary) ||
        readString(dynamicSummary.content) ||
        readString((record.dynamic_summary && typeof record.dynamic_summary === 'object'
        ? (record.dynamic_summary as Record<string, unknown>).content
        : undefined))
      ),
    fullName: readString(personalInfo.full_name) || currentForm.fullName,
    email: readString(personalInfo.email) || currentForm.email,
    phone: readString(personalInfo.phone) || currentForm.phone,
    location: readString(personalInfo.location) || currentForm.location,
    linkedin: readString(personalInfo.linkedin) || currentForm.linkedin,
    website: readString(personalInfo.website) || readString(personalInfo.github) || currentForm.website,
    portfolio: readString(personalInfo.portfolio) || currentForm.portfolio,
    templateId: normalizeCvTemplateId(exportOptions.template_id ?? preferences.template_id ?? currentForm.templateId, templates),
    theme:
      (readString(exportOptions.theme ?? preferences.theme) as ThemeType) ||
      currentForm.theme,
    pageLimitMode:
      (readString(exportOptions.page_limit_mode ?? preferences.page_limit_mode) as PageLimitMode) ||
      currentForm.pageLimitMode,
    includePhoto:
      typeof preferences.include_photo === 'boolean'
        ? preferences.include_photo
        : currentForm.includePhoto,
    workExperience: normalizedWorkExperience.length > 0 ? normalizedWorkExperience : [createWorkExperience()],
    education: normalizedEducation.length > 0 ? normalizedEducation : [createEducation()],
    skills:
      readStringArray(skills.skills).join('\n') ||
      readStringArray(skills.skills_final).join('\n') ||
      readStringArray(skills.skills_ai_suggested).join('\n') ||
      readStringArray(skills.skills_raw).join('\n') ||
      readStringArray(dynamicSkills.items).join('\n') ||
      readString(dynamicSkills.content),
    projects: normalizedProjects.length > 0 ? normalizedProjects : [createProject()],
    certifications: normalizedCertifications.length > 0 ? normalizedCertifications : [createCertification()],
    additionalSections: normalizedAdditionalSections,
  }
}

function buildEducationDetails(education: UserEducation) {
  const parts = []

  if (education.location.trim()) {
    parts.push(`Location: ${education.location.trim()}`)
  }

  const sanitizedDetails = stripEducationLocationLines(
    sanitizeEducationDetailsText(education.details, { degree: education.degree, field: education.field })
  )

  if (sanitizedDetails) {
    parts.push(sanitizedDetails)
  }

  return parts.join('\n')
}

function buildSummaryJobDescription(form: UserCVForm) {
  const experienceLines = form.workExperience
    .flatMap((item) => {
      const headerParts = [item.role.trim(), item.company.trim()].filter(Boolean)
      const dateRange = [item.startDate.trim(), item.isCurrent ? 'Present' : item.endDate.trim()].filter(Boolean).join(' to ')
      const header = [headerParts.join(' at '), dateRange].filter(Boolean).join(' | ')
      const bullets = splitLines(item.responsibilities).slice(0, 3)
      const technologies = splitLines(item.technologies).slice(0, 5)

      return [
        header ? `- ${header}` : '',
        ...bullets.map((bullet) => `- ${bullet}`),
        technologies.length > 0 ? `- Technologies: ${technologies.join(', ')}` : '',
      ]
    })
    .filter(Boolean)
    .slice(0, 12)

  const educationLines = form.education
    .flatMap((item) => {
      const header = [item.degree.trim(), item.field.trim(), item.institution.trim()].filter(Boolean).join(' - ')
      const details = splitLines(item.details).slice(0, 2)

      return [
        header ? `- ${header}` : '',
        ...details.map((line) => `- ${line}`),
      ]
    })
    .filter(Boolean)
    .slice(0, 6)

  const skillLines = splitLines(form.skills).slice(0, 10)

  return [
    'Task: Write a professional CV summary only.',
    'Output requirements:',
    '- Write 3 to 4 sentences only.',
    '- Base every sentence on the evidence provided below.',
    '- Make it sound like a real CV summary, not a template or evaluation.',
    '- Do not start with phrases like "Candidate targeting" or "Experienced professional with background in multiple domains."',
    '- Do not mention missing information, assumptions, or generic filler.',
    `Target role: ${form.targetRole.trim()}`,
    `Target industry: ${form.targetIndustry.trim()}`,
    form.fullName.trim() ? `Candidate name: ${form.fullName.trim()}` : '',
    experienceLines.length > 0 ? `Experience evidence:\n${experienceLines.join('\n')}` : '',
    educationLines.length > 0 ? `Education evidence:\n${educationLines.join('\n')}` : '',
    skillLines.length > 0 ? `Skills evidence:\n- ${skillLines.join('\n- ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

function getSummaryToneInstruction(tone: ToneType) {
  switch (tone) {
    case 'confident':
      return 'Use a confident, assured tone. Sound strong and direct without exaggerating or inventing achievements.'
    case 'concise':
      return 'Use a concise, tight tone. Keep the summary compact, clear, and efficient without filler.'
    case 'formal':
    default:
      return 'Use a formal, polished professional tone suitable for a CV.'
  }
}

function buildPayload(form: UserCVForm): BuildCvRequest {
  const normalizeBullets = (item: UserWorkExperience) => splitLines(stripBlockedGenericAiText(item.responsibilities))
  const optionalString = (value: string) => {
    const trimmed = value.trim()
    return trimmed ? trimmed : undefined
  }

  const workExperience = form.workExperience
    .map((item) => {
      const technologies = form.cvMode === 'tech' ? splitLines(item.technologies) : []
      const bullets = normalizeBullets(item)

      return {
        id: item.id,
        ...(optionalString(item.company) ? { company: optionalString(item.company) } : {}),
        ...(optionalString(item.role) ? { role: optionalString(item.role) } : {}),
        ...(optionalString(item.location) ? { location: optionalString(item.location) } : {}),
        ...(optionalString(item.startDate) ? { start_date: optionalString(item.startDate) } : {}),
        ...(!item.isCurrent && optionalString(item.endDate) ? { end_date: optionalString(item.endDate) } : {}),
        is_current: item.isCurrent,
        employment_type: item.employmentType as EmploymentType,
        ...(bullets.length > 0 ? { bullets } : {}),
        ...(technologies.length > 0 ? { technologies } : {}),
      }
    })
    .filter(
      (item) =>
        'company' in item ||
        'role' in item ||
        'location' in item ||
        'start_date' in item ||
        'end_date' in item ||
        item.is_current ||
        'bullets' in item ||
        'technologies' in item
    )

  const education = form.education
    .map((item) => {
      const details = buildEducationDetails(item)

      return {
        id: item.id,
        ...(optionalString(item.institution) ? { institution: optionalString(item.institution) } : {}),
        ...(optionalString(item.degree) ? { degree: optionalString(item.degree) } : {}),
        ...(optionalString(item.field) ? { field: optionalString(item.field) } : {}),
        ...(optionalString(item.startDate) ? { start_date: optionalString(item.startDate) } : {}),
        ...(optionalString(item.endDate) ? { end_date: optionalString(item.endDate) } : {}),
        ...(optionalString(item.grade) ? { grade: optionalString(item.grade) } : {}),
        ...(details ? { details } : {}),
      }
    })
    .filter(
      (item) =>
        'institution' in item ||
        'degree' in item ||
        'field' in item ||
        'start_date' in item ||
        'end_date' in item ||
        'grade' in item ||
        'details' in item
    )

  const skillsList = splitLines(form.skills)

  const projects =
    form.cvMode === 'tech'
      ? form.projects
          .map((item) => {
            const technologies = splitLines(item.technologies)

            return {
              id: item.id,
              ...(optionalString(item.name) ? { name: optionalString(item.name) } : {}),
              ...(optionalString(item.role) ? { role: optionalString(item.role) } : {}),
              ...(optionalString(item.description) ? { description: optionalString(item.description) } : {}),
              ...(optionalString(item.link) ? { link: optionalString(item.link) } : {}),
              ...(technologies.length > 0 ? { technologies } : {}),
            }
          })
          .filter(
            (item) =>
              'name' in item ||
              'role' in item ||
              'description' in item ||
              'link' in item ||
              'technologies' in item
          )
      : []

  const certifications = form.certifications
    .map((item) => ({
      id: item.id,
      ...(optionalString(item.name) ? { name: optionalString(item.name) } : {}),
      ...(optionalString(item.issuer) ? { issuer: optionalString(item.issuer) } : {}),
      ...(optionalString(item.issueDate) ? { issue_date: optionalString(item.issueDate) } : {}),
      ...(optionalString(item.expiryDate) ? { expiry_date: optionalString(item.expiryDate) } : {}),
      ...(optionalString(item.credentialId) ? { credential_id: optionalString(item.credentialId) } : {}),
      ...(optionalString(item.credentialUrl) ? { credential_url: optionalString(item.credentialUrl) } : {}),
      ...(optionalString(item.notes) ? { notes: optionalString(item.notes) } : {}),
    }))
    .filter(
      (item) =>
        'name' in item ||
        'issuer' in item ||
        'issue_date' in item ||
        'expiry_date' in item ||
        'credential_id' in item ||
        'credential_url' in item ||
        'notes' in item
    )

  const additionalSections = form.additionalSections
    .map((item) => ({
      id: item.id,
      title: item.title.trim() || 'Additional Section',
      ...(optionalString(item.content) ? { content: optionalString(item.content) } : {}),
    }))
    .filter((item) => Boolean(item.title.trim()) || 'content' in item)

  const payload: BuildCvRequest = {
    ...(optionalString(form.versionName) ? { version_name: optionalString(form.versionName) } : {}),
    status: 'draft',
    target: {
      ...(optionalString(form.targetRole) ? { target_role: optionalString(form.targetRole) } : {}),
      ...(optionalString(form.targetIndustry) ? { target_industry: optionalString(form.targetIndustry) } : {}),
      ...(optionalString(stripBlockedGenericAiText(form.summary))
        ? { summary: optionalString(stripBlockedGenericAiText(form.summary)) }
        : {}),
      tone: form.tone,
    },
    personal_info: {
      ...(optionalString(form.fullName) ? { full_name: optionalString(form.fullName) } : {}),
      ...(optionalString(form.email) ? { email: optionalString(form.email) } : {}),
      ...(optionalString(form.phone) ? { phone: optionalString(form.phone) } : {}),
      ...(optionalString(form.location) ? { location: optionalString(form.location) } : {}),
      ...(optionalString(form.linkedin) ? { linkedin: optionalString(form.linkedin) } : {}),
      ...(optionalString(form.website) ? { github: optionalString(form.website) } : {}),
      ...(optionalString(form.portfolio) ? { portfolio: optionalString(form.portfolio) } : {}),
    },
    preferences: {
      template_id: form.templateId,
      theme: form.theme,
      page_limit_mode: form.pageLimitMode,
      include_photo: form.includePhoto,
      cv_mode: form.cvMode,
    },
    ai_metadata: {},
    export_options: {
      template_id: form.templateId,
      theme: form.theme,
      page_limit_mode: form.pageLimitMode,
    },
  }

  if (workExperience.length > 0) {
    payload.work_experience = workExperience
  }

  if (education.length > 0) {
    payload.education = education
  }

  if (skillsList.length > 0) {
    payload.skills = { skills: skillsList }
  }

  if (projects.length > 0) {
    payload.projects = projects
  }

  if (certifications.length > 0) {
    payload.certifications = certifications
  }

  if (additionalSections.length > 0) {
    payload.additional_sections = additionalSections
  }

  return payload
}

function getFormPayloadFingerprint(form: UserCVForm) {
  return JSON.stringify(buildPayload(form))
}

function isUnauthorizedError(error: unknown) {
  const message = getErrorMessage(error).toLowerCase()
  return message.includes('status 401') || message.includes('unauthorized')
}

const AI_UNAVAILABLE_MESSAGE =
  'Build CV AI suggestions are currently unavailable on the backend. The server is returning a fallback response instead of generated content.'

function stringifyUnknown(value: unknown) {
  if (typeof value === 'string') {
    return value
  }

  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}

function hasAiUnavailableSignal(value: unknown) {
  const combined = [getErrorMessage(value), stringifyUnknown(value)].join('\n').toLowerCase()

  return (
    combined.includes('suggestion unavailable without ai') ||
    combined.includes('provide groq api key') ||
    combined.includes('groq api key') ||
    combined.includes('richer output')
  )
}

function normalizeDraftDetails(cvId: string, value: unknown, templates: CvTemplateOption[]): SavedDraftDetails {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const preferences =
    record.preferences && typeof record.preferences === 'object'
      ? (record.preferences as Record<string, unknown>)
      : {}
  const exportOptions =
    record.export_options && typeof record.export_options === 'object'
      ? (record.export_options as Record<string, unknown>)
      : {}

  return {
    id: cvId,
    label:
      (typeof record.version_name === 'string' && record.version_name) ||
      (record.target &&
      typeof record.target === 'object' &&
      typeof (record.target as Record<string, unknown>).target_role === 'string'
        ? ((record.target as Record<string, unknown>).target_role as string)
        : '') ||
      (record.personal_info &&
      typeof record.personal_info === 'object' &&
      typeof (record.personal_info as Record<string, unknown>).full_name === 'string'
        ? ((record.personal_info as Record<string, unknown>).full_name as string)
        : '') ||
      'Your CV',
    status: typeof record.status === 'string' ? record.status : 'draft',
    templateId: normalizeCvTemplateId(exportOptions.template_id ?? preferences.template_id, templates),
  }
}

function extractGeneratedSummary(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return sanitizeAiTextCandidate(value)
  }

  if (!value || typeof value !== 'object') {
    return ''
  }

  const record = value as Record<string, unknown>
  const target =
    record.target && typeof record.target === 'object'
      ? (record.target as Record<string, unknown>)
      : null
  const aiResult =
    record.ai_result && typeof record.ai_result === 'object'
      ? (record.ai_result as Record<string, unknown>)
      : null
  const dynamicSummary =
    record.dynamic_summary && typeof record.dynamic_summary === 'object'
      ? (record.dynamic_summary as Record<string, unknown>)
      : null
  const nestedCv =
    record.cv && typeof record.cv === 'object'
      ? (record.cv as Record<string, unknown>)
      : null
  const nestedTarget =
    nestedCv?.target && typeof nestedCv.target === 'object'
      ? (nestedCv.target as Record<string, unknown>)
      : null
  const nestedCvMetadata =
    nestedCv?.ai_metadata && typeof nestedCv.ai_metadata === 'object'
      ? (nestedCv.ai_metadata as Record<string, unknown>)
      : null
  const nestedDynamicSummary =
    nestedCvMetadata?.dynamic_summary && typeof nestedCvMetadata.dynamic_summary === 'object'
      ? (nestedCvMetadata.dynamic_summary as Record<string, unknown>)
      : null
  const nestedGenerateSummary =
    nestedCvMetadata?.generate_summary && typeof nestedCvMetadata.generate_summary === 'object'
      ? (nestedCvMetadata.generate_summary as Record<string, unknown>)
      : null
  const dynamicCustom =
    record.dynamic_custom && typeof record.dynamic_custom === 'object'
      ? (record.dynamic_custom as Record<string, unknown>)
      : null
  const nestedDynamicCustom =
    nestedCvMetadata?.dynamic_custom && typeof nestedCvMetadata.dynamic_custom === 'object'
      ? (nestedCvMetadata.dynamic_custom as Record<string, unknown>)
      : null

  const candidates = [
    record.data,
    record.message,
    aiResult?.summary,
    aiResult?.content,
    nestedGenerateSummary?.summary,
    nestedGenerateSummary?.content,
    dynamicSummary?.content,
    dynamicCustom?.content,
    nestedDynamicSummary?.content,
    nestedDynamicCustom?.content,
    nestedTarget?.summary_final,
    nestedTarget?.summary_ai,
    nestedTarget?.summary_raw,
    nestedTarget?.summary,
    target?.summary_final,
    target?.summary_ai,
    target?.summary_raw,
    target?.summary,
    record.summary_final,
    record.summary_ai,
    record.summary_raw,
  ]

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const sanitizedCandidate = sanitizeAiTextCandidate(candidate)

      if (sanitizedCandidate) {
        return sanitizedCandidate
      }
    }
  }

  return ''
}

function isWeakGeneratedSummary(value: string, tone: ToneType) {
  const normalized = value.trim().toLowerCase()

  if (!normalized) {
    return true
  }

  if (isBlockedGenericAiLine(normalized)) {
    return true
  }

  const minimumLength = tone === 'concise' ? 45 : 70
  return normalized.length < minimumLength
}

function isBlockedGenericAiText(value: string) {
  const normalized = value.trim().toLowerCase()

  if (!normalized) {
    return true
  }

  return isBlockedGenericAiLine(normalized)
}

function isWeakEducationDetails(value: string) {
  const normalized = value.trim()

  if (!normalized) {
    return true
  }

  if (isBlockedGenericAiText(normalized)) {
    return true
  }

  if (isEducationJsonLikeText(normalized)) {
    return true
  }

  return false
}

function isUsableEducationGeneration(details: string) {
  return Boolean(details.trim())
}

function isEducationReviewPayload(value: Record<string, unknown>) {
  return (
    'score' in value ||
    'strengths' in value ||
    'weaknesses' in value ||
    'next_steps' in value
  )
}

function isEducationJsonLikeText(value: string) {
  const normalized = value.trim().toLowerCase()

  if (!normalized) {
    return false
  }

  return (
    normalized.startsWith('here is a strict json response') ||
    normalized.startsWith('{') ||
    normalized.includes('"score"') ||
    normalized.includes('"strengths"') ||
    normalized.includes('"weaknesses"') ||
    normalized.includes('"next_steps"')
  )
}

function isWeakGeneratedSkills(value: string[], cvMode: UserCVForm['cvMode']) {
  if (value.length === 0) {
    return true
  }

  const normalized = value.map((item) => item.trim().toLowerCase()).filter(Boolean)

  if (normalized.length < 3) {
    return true
  }

  const genericOnlySkills = [
    'communication',
    'teamwork',
    'problem solving',
    'time management',
    'leadership',
    'adaptability',
    'organization',
  ]

  if (cvMode === 'tech') {
    const hasTechSignal = normalized.some((item) =>
      /(react|typescript|javascript|node|python|django|fastapi|sql|firebase|aws|azure|docker|api|git|next|cloud|devops|html|css)/.test(item)
    )

    if (!hasTechSignal && normalized.every((item) => genericOnlySkills.includes(item))) {
      return true
    }
  }

  return false
}

function extractGeneratedSkills(value: unknown): string[] {
  const parseSkillText = (input: unknown) => {
    if (typeof input !== 'string') {
      return []
    }

    return input
      .replace(/^suggested skills\s*:\s*/i, '')
      .split(/\r?\n|,|;|\||•/)
      .map((item) => item.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean)
  }

  const sanitizeSkills = (items: string[]) =>
    items
      .map((item) => item.replace(/^\d+[\).\s-]+/, '').trim())
      .filter(Boolean)

  if (typeof value === 'string') {
    return Array.from(new Set(sanitizeSkills(parseSkillText(value))))
  }

  if (Array.isArray(value)) {
    return Array.from(
      new Set(sanitizeSkills(value.flatMap((item) => (typeof item === 'string' ? parseSkillText(item) : []))))
    )
  }

  if (!value || typeof value !== 'object') {
    return []
  }

  const record = value as Record<string, unknown>
  const aiMetadata =
    record.ai_metadata && typeof record.ai_metadata === 'object'
      ? (record.ai_metadata as Record<string, unknown>)
      : null
  const dynamicSkills =
    record.dynamic_skills && typeof record.dynamic_skills === 'object'
      ? (record.dynamic_skills as Record<string, unknown>)
      : null
  const metadataDynamicSkills =
    aiMetadata?.dynamic_skills && typeof aiMetadata.dynamic_skills === 'object'
      ? (aiMetadata.dynamic_skills as Record<string, unknown>)
      : null
  const metadataDynamicCustom =
    aiMetadata?.dynamic_custom && typeof aiMetadata.dynamic_custom === 'object'
      ? (aiMetadata.dynamic_custom as Record<string, unknown>)
      : null
  const nestedCv =
    record.cv && typeof record.cv === 'object'
      ? (record.cv as Record<string, unknown>)
      : null
  const nestedCvMetadata =
    nestedCv?.ai_metadata && typeof nestedCv.ai_metadata === 'object'
      ? (nestedCv.ai_metadata as Record<string, unknown>)
      : null
  const nestedCvDynamicSkills =
    nestedCvMetadata?.dynamic_skills && typeof nestedCvMetadata.dynamic_skills === 'object'
      ? (nestedCvMetadata.dynamic_skills as Record<string, unknown>)
      : null
  const nestedCvDynamicCustom =
    nestedCvMetadata?.dynamic_custom && typeof nestedCvMetadata.dynamic_custom === 'object'
      ? (nestedCvMetadata.dynamic_custom as Record<string, unknown>)
      : null
  const skills =
    record.skills && typeof record.skills === 'object'
      ? (record.skills as Record<string, unknown>)
      : null
  const aiResult =
    record.ai_result && typeof record.ai_result === 'object'
      ? (record.ai_result as Record<string, unknown>)
      : null

  const candidates = [
    ...readStringArray(record.data),
    ...parseSkillText(record.data),
    ...parseSkillText(record.message),
    ...(aiResult ? readStringArray(aiResult.items) : []),
    ...(aiResult ? parseSkillText(aiResult.content) : []),
    ...(dynamicSkills ? readStringArray(dynamicSkills.items) : []),
    ...(dynamicSkills ? parseSkillText(dynamicSkills.content) : []),
    ...(metadataDynamicSkills ? readStringArray(metadataDynamicSkills.items) : []),
    ...(metadataDynamicSkills ? parseSkillText(metadataDynamicSkills.content) : []),
    ...(metadataDynamicCustom ? readStringArray(metadataDynamicCustom.items) : []),
    ...(metadataDynamicCustom ? parseSkillText(metadataDynamicCustom.content) : []),
    ...(nestedCvDynamicSkills ? readStringArray(nestedCvDynamicSkills.items) : []),
    ...(nestedCvDynamicSkills ? parseSkillText(nestedCvDynamicSkills.content) : []),
    ...(nestedCvDynamicCustom ? readStringArray(nestedCvDynamicCustom.items) : []),
    ...(nestedCvDynamicCustom ? parseSkillText(nestedCvDynamicCustom.content) : []),
    ...(skills ? readStringArray(skills.skills) : []),
    ...(skills ? readStringArray(skills.skills_final) : []),
    ...(skills ? readStringArray(skills.skills_ai_suggested) : []),
  ]

  return Array.from(new Set(sanitizeSkills(candidates.filter(Boolean))))
}

function extractGeneratedAssistText(value: unknown): string {
  if (Array.isArray(value)) {
    return stripBlockedGenericAiText(
      value
      .flatMap((item) => {
        if (typeof item === 'string') {
          return sanitizeAiTextCandidate(item)
        }

        if (item && typeof item === 'object') {
          const nestedItem = item as Record<string, unknown>
          return [
            sanitizeAiTextCandidate(nestedItem.text),
            sanitizeAiTextCandidate(nestedItem.content),
            sanitizeAiTextCandidate(nestedItem.message),
            sanitizeAiTextCandidate(nestedItem.result),
          ].filter(Boolean)
        }

        return []
      })
      .filter(Boolean)
      .join('\n')
    )
  }

  if (typeof value === 'string' && value.trim()) {
    return sanitizeAiTextCandidate(value)
  }

  if (!value || typeof value !== 'object') {
    return ''
  }

  const record = value as Record<string, unknown>
  const aiResult =
    record.ai_result && typeof record.ai_result === 'object'
      ? (record.ai_result as Record<string, unknown>)
      : null
  const cvRecord =
    record.cv && typeof record.cv === 'object'
      ? (record.cv as Record<string, unknown>)
      : null
  const cvAiMetadata =
    cvRecord?.ai_metadata && typeof cvRecord.ai_metadata === 'object'
      ? (cvRecord.ai_metadata as Record<string, unknown>)
      : null
  const dynamicCustom =
    cvAiMetadata?.dynamic_custom && typeof cvAiMetadata.dynamic_custom === 'object'
      ? (cvAiMetadata.dynamic_custom as Record<string, unknown>)
      : null
  const candidates: unknown[] = [
    record.content,
    record.review,
    record.message,
    record.summary,
    record.education_details,
    record.educationDetail,
    record.text,
    record.result,
    record.detail,
    record.output,
    record.generated_text,
    record.generatedText,
    record.responsibilities,
    aiResult?.content,
    aiResult?.education_details,
    aiResult?.educationDetail,
    aiResult?.message,
    aiResult?.result,
    aiResult?.text,
    dynamicCustom?.content,
    dynamicCustom?.message,
    dynamicCustom?.result,
    dynamicCustom?.text,
  ]

  if (Array.isArray(record.suggestions)) {
    candidates.push(record.suggestions)
  }

  if (Array.isArray(record.items)) {
    candidates.push(record.items)
  }

  if (Array.isArray(aiResult?.items)) {
    candidates.push(aiResult.items)
  }

  if (Array.isArray(dynamicCustom?.items)) {
    candidates.push(dynamicCustom.items)
  }

  if (Array.isArray(record.bullets)) {
    candidates.push(record.bullets)
  }

  if (Array.isArray(record.final_bullets)) {
    candidates.push(record.final_bullets)
  }

  if (Array.isArray(record.ai_generated_bullets)) {
    candidates.push(record.ai_generated_bullets)
  }

  if (record.data && typeof record.data === 'object') {
    const nested = record.data as Record<string, unknown>
    candidates.push(
      nested.content,
      nested.review,
      nested.message,
      nested.summary,
      nested.education_details,
      nested.educationDetail,
      nested.text,
      nested.result,
      nested.detail,
      nested.output,
      nested.generated_text,
      nested.generatedText,
      nested.responsibilities
    )

    if (Array.isArray(nested.suggestions)) {
      candidates.push(nested.suggestions)
    }

    if (Array.isArray(nested.items)) {
      candidates.push(nested.items)
    }

    if (Array.isArray(nested.bullets)) {
      candidates.push(nested.bullets)
    }

    if (Array.isArray(nested.final_bullets)) {
      candidates.push(nested.final_bullets)
    }

    if (Array.isArray(nested.ai_generated_bullets)) {
      candidates.push(nested.ai_generated_bullets)
    }
  }

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      const joined = candidate
        .flatMap((item) => {
          if (typeof item === 'string') {
            return sanitizeAiTextCandidate(item)
          }

          if (item && typeof item === 'object') {
            const nestedItem = item as Record<string, unknown>
            return [
              sanitizeAiTextCandidate(nestedItem.text),
              sanitizeAiTextCandidate(nestedItem.content),
              sanitizeAiTextCandidate(nestedItem.message),
              sanitizeAiTextCandidate(nestedItem.result),
            ].filter(Boolean)
          }

          return []
        })
        .filter(Boolean)
        .join('\n')

      const sanitizedJoined = stripBlockedGenericAiText(joined)

      if (sanitizedJoined) {
        return sanitizedJoined
      }
    }

    if (typeof candidate === 'string' && candidate.trim()) {
      const sanitizedCandidate = sanitizeAiTextCandidate(candidate)

      if (sanitizedCandidate) {
        return sanitizedCandidate
      }
    }
  }

  return ''
}

function extractGeneratedEducationDetails(value: unknown): string {
  if (Array.isArray(value)) {
    return stripBlockedGenericAiText(
      value
        .flatMap((item) => {
          if (typeof item === 'string') {
            return sanitizeAiTextCandidate(item)
          }

          if (!item || typeof item !== 'object') {
            return []
          }

          const nestedItem = item as Record<string, unknown>
          return [
            sanitizeAiTextCandidate(nestedItem.education_details),
            sanitizeAiTextCandidate(nestedItem.educationDetail),
            sanitizeAiTextCandidate(nestedItem.content),
            sanitizeAiTextCandidate(nestedItem.text),
            sanitizeAiTextCandidate(nestedItem.message),
            sanitizeAiTextCandidate(nestedItem.result),
          ].filter(Boolean)
        })
        .filter(Boolean)
        .join('\n')
    )
  }

  if (typeof value === 'string' && value.trim()) {
    if (isEducationJsonLikeText(value)) {
      const jsonStart = value.indexOf('{')

      if (jsonStart >= 0) {
        try {
          return extractGeneratedEducationDetails(JSON.parse(value.slice(jsonStart)))
        } catch {
          return ''
        }
      }

      return ''
    }

    return sanitizeAiTextCandidate(value)
  }

  if (!value || typeof value !== 'object') {
    return ''
  }

  const record = value as Record<string, unknown>
  const aiResult =
    record.ai_result && typeof record.ai_result === 'object'
      ? (record.ai_result as Record<string, unknown>)
      : null
  const cvRecord =
    record.cv && typeof record.cv === 'object'
      ? (record.cv as Record<string, unknown>)
      : null
  const cvAiMetadata =
    cvRecord?.ai_metadata && typeof cvRecord.ai_metadata === 'object'
      ? (cvRecord.ai_metadata as Record<string, unknown>)
      : null
  const dynamicEducationDetails =
    cvAiMetadata?.dynamic_education_details && typeof cvAiMetadata.dynamic_education_details === 'object'
      ? (cvAiMetadata.dynamic_education_details as Record<string, unknown>)
      : null
  const dynamicCustom =
    cvAiMetadata?.dynamic_custom && typeof cvAiMetadata.dynamic_custom === 'object'
      ? (cvAiMetadata.dynamic_custom as Record<string, unknown>)
      : null

  if (isEducationReviewPayload(record)) {
    return extractGeneratedEducationDetails(record.education_details)
  }

  if (aiResult && isEducationReviewPayload(aiResult)) {
    return extractGeneratedEducationDetails(aiResult.education_details)
  }

  const candidates: unknown[] = [
    record.education_details,
    record.educationDetail,
    aiResult?.education_details,
    aiResult?.educationDetail,
    aiResult?.content,
    dynamicEducationDetails?.content,
    dynamicEducationDetails?.text,
    dynamicEducationDetails?.message,
    dynamicEducationDetails?.result,
    dynamicCustom?.content,
  ]

  if (Array.isArray(record.items)) {
    candidates.push(record.items)
  }

  if (Array.isArray(record.suggestions)) {
    candidates.push(record.suggestions)
  }

  if (Array.isArray(aiResult?.items)) {
    candidates.push(aiResult.items)
  }

  if (Array.isArray(dynamicCustom?.items)) {
    candidates.push(dynamicCustom.items)
  }

  if (Array.isArray(dynamicEducationDetails?.items)) {
    candidates.push(dynamicEducationDetails.items)
  }

  if (record.data && typeof record.data === 'object') {
    const nested = record.data as Record<string, unknown>

    if (isEducationReviewPayload(nested)) {
      candidates.push(nested.education_details)
    }

    candidates.push(
      nested.education_details,
      nested.educationDetail
    )

    if (Array.isArray(nested.items)) {
      candidates.push(nested.items)
    }

    if (Array.isArray(nested.suggestions)) {
      candidates.push(nested.suggestions)
    }
  }

  for (const candidate of candidates) {
    const parsed = extractGeneratedEducationDetails(candidate)
    if (parsed) {
      return parsed
    }
  }

  return ''
}

function safeStringifyDebug(value: unknown) {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function extractExperienceResponsibilities(value: unknown): string {
  if (Array.isArray(value)) {
    return stripBlockedGenericAiText(
      value
      .flatMap((item) => {
        if (typeof item === 'string') {
          return sanitizeAiTextCandidate(item)
        }

        if (item && typeof item === 'object') {
          const nestedItem = item as Record<string, unknown>
          return [
            ...readStringArray(nestedItem.final_bullets),
            ...readStringArray(nestedItem.ai_generated_bullets),
            ...readStringArray(nestedItem.responsibilities_raw),
            ...readStringArray(nestedItem.bullets),
            sanitizeAiTextCandidate(nestedItem.responsibilities),
            sanitizeAiTextCandidate(nestedItem.text),
            sanitizeAiTextCandidate(nestedItem.content),
          ].filter(Boolean)
        }

        return []
      })
      .filter(Boolean)
      .join('\n')
    )
  }

  if (!value || typeof value !== 'object') {
    return ''
  }

  const record = value as Record<string, unknown>
  const workExperience = Array.isArray(record.work_experience) ? record.work_experience : []
  const aiResult =
    record.ai_result && typeof record.ai_result === 'object'
      ? (record.ai_result as Record<string, unknown>)
      : null
  const cvRecord =
    record.cv && typeof record.cv === 'object'
      ? (record.cv as Record<string, unknown>)
      : null
  const cvAiMetadata =
    cvRecord?.ai_metadata && typeof cvRecord.ai_metadata === 'object'
      ? (cvRecord.ai_metadata as Record<string, unknown>)
      : null
  const dynamicCustom =
    cvAiMetadata?.dynamic_custom && typeof cvAiMetadata.dynamic_custom === 'object'
      ? (cvAiMetadata.dynamic_custom as Record<string, unknown>)
      : null
  const directCandidates = [
    ...readStringArray(record.final_bullets),
    ...readStringArray(record.ai_generated_bullets),
    ...readStringArray(record.responsibilities_raw),
    ...readStringArray(record.bullets),
    ...readStringArray(aiResult?.items),
    ...readStringArray(dynamicCustom?.items),
  ]

  if (directCandidates.length > 0) {
    return stripBlockedGenericAiText(directCandidates.join('\n'))
  }

  const directTextCandidates = [
    readString(aiResult?.content),
    readString(dynamicCustom?.content),
  ].filter(Boolean)

  if (directTextCandidates.length > 0) {
    return stripBlockedGenericAiText(directTextCandidates.join('\n'))
  }

  for (const item of workExperience) {
    if (!item || typeof item !== 'object') {
      continue
    }

    const entry = item as Record<string, unknown>
    const candidates = [
      ...readStringArray(entry.final_bullets),
      ...readStringArray(entry.ai_generated_bullets),
      ...readStringArray(entry.responsibilities_raw),
      ...readStringArray(entry.bullets),
    ]

    if (candidates.length > 0) {
      return stripBlockedGenericAiText(candidates.join('\n'))
    }
  }

  return ''
}

export function CVBuilderForm() {
  const { profile, user, loading } = useUserAuth()
  const { isPremiumUser, openPremiumDialog } = usePremium()
  const [loginOpen, setLoginOpen] = useState(false)
  const [form, setForm] = useState<UserCVForm>(defaultForm)
  const [availableTemplates, setAvailableTemplates] = useState<CvTemplateOption[]>(DEFAULT_CV_TEMPLATES)
  const [currentStep, setCurrentStep] = useState<BuilderStepId>('defaults')
  const [isSaving, setIsSaving] = useState(false)
  const [savedPayloadFingerprint, setSavedPayloadFingerprint] = useState<string | null>(null)
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saveSuccess, setSaveSuccess] = useState('')
  const [templateNotice, setTemplateNotice] = useState('')
  const [aiDebugInfo, setAiDebugInfo] = useState<AiDebugInfo | null>(null)
  const [savedDrafts, setSavedDrafts] = useState<SavedDraftSummary[]>([])
  const [, setIsLoadingDrafts] = useState(true)
  const [isLoadingDraftForEdit, setIsLoadingDraftForEdit] = useState(false)
  const [currentCvId, setCurrentCvId] = useState<string | null>(null)
  const [selectedDraftId, setSelectedDraftId] = useState<string>('')
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>(DEFAULT_CV_TEMPLATES[0].id)
  const [previewHtml, setPreviewHtml] = useState('')
  const [previewError, setPreviewError] = useState('')
  const [isLoadingPreview, setIsLoadingPreview] = useState(false)
  const [previewRefreshVersion, setPreviewRefreshVersion] = useState(0)
  const [isDownloadingPreview, setIsDownloadingPreview] = useState(false)
  const [isViewingPreview, setIsViewingPreview] = useState(false)
  const [generatingExperienceId, setGeneratingExperienceId] = useState<string | null>(null)
  const [generatingEducationId, setGeneratingEducationId] = useState<string | null>(null)
  const [isGeneratingSkills, setIsGeneratingSkills] = useState(false)
  const [generatingTechnologiesKey, setGeneratingTechnologiesKey] = useState<string | null>(null)
  const [generatingProjectDescriptionId, setGeneratingProjectDescriptionId] = useState<string | null>(null)
  const [technologySuggestions, setTechnologySuggestions] = useState<Record<string, string[]>>({})

  useEffect(() => {
    let active = true

    async function loadTemplateSettings() {
      try {
        const templateSnap = await getDoc(doc(db, 'site_config', 'cv_tools'))

        if (!active) {
          return
        }

        setAvailableTemplates(
          templateSnap.exists() ? normalizeCvToolConfig(templateSnap.data()).templates : DEFAULT_CV_TEMPLATES
        )
      } catch {
        if (active) {
          setAvailableTemplates(DEFAULT_CV_TEMPLATES)
        }
      }
    }

    void loadTemplateSettings()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true

    async function loadDrafts() {
      if (loading) {
        return
      }

      if (!user) {
        if (active) {
          setSavedDrafts([])
          setSavedPayloadFingerprint(null)
          setIsLoadingDrafts(false)
        }
        return
      }

      try {
        const response = await listBuildCvs()
        const normalizedDrafts = normalizeSavedDrafts(response)

        if (active) {
          if (normalizedDrafts.length > 0) {
            setSavedDrafts(normalizedDrafts)
            const cachedCvId = getLastBuildCvId(user.uid)
            const resolvedCvId = normalizedDrafts.some((draft) => draft.id === cachedCvId)
              ? cachedCvId
              : normalizedDrafts[0].id
            await loadDraftIntoForm(resolvedCvId, { showSuccess: false, resetStep: false })
          } else {
            setSavedPayloadFingerprint(null)
            const cachedCvId = getLastBuildCvId(user.uid)
            const fallbackCvIds = [cachedCvId, user.uid].filter(
              (value, index, array): value is string => Boolean(value) && array.indexOf(value) === index
            )

            if (fallbackCvIds.length > 0) {
              let recovered = false

              for (const fallbackCvId of fallbackCvIds) {
                try {
                  const cachedDraftRecord = await getBuildCv(fallbackCvId)
                  const cachedDraftDetails = normalizeDraftDetails(fallbackCvId, cachedDraftRecord, availableTemplates)
                  setSavedDrafts([{ id: cachedDraftDetails.id, label: cachedDraftDetails.label, status: cachedDraftDetails.status }])
                  await loadDraftIntoForm(fallbackCvId, { showSuccess: false, resetStep: false })
                  recovered = true
                  break
                } catch {
                  continue
                }
              }

              if (!recovered) {
                setSavedDrafts([])
                setLastBuildCvId(user.uid, '')
              }
            } else {
              setSavedDrafts([])
            }
          }
        }
      } catch {
        if (active) {
          setSavedDrafts([])
        }
      } finally {
        if (active) {
          setIsLoadingDrafts(false)
        }
      }
    }

    void loadDrafts()

    return () => {
      active = false
    }
    // loadDraftIntoForm closes over the current form; adding it here would reload drafts after every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableTemplates, loading, user])

  useEffect(() => {
    const accessibleTemplates = getAccessibleCvTemplates(availableTemplates, isPremiumUser)
    const allowedTemplates = accessibleTemplates.length > 0 ? accessibleTemplates : DEFAULT_CV_TEMPLATES
    const nextTemplateId = normalizeCvTemplateId(form.templateId, allowedTemplates)

    if (nextTemplateId !== form.templateId) {
      setForm((current) => ({ ...current, templateId: nextTemplateId }))
    }

    setSelectedTemplate((current) => normalizeCvTemplateId(current || nextTemplateId, allowedTemplates))
  }, [availableTemplates, form.templateId, isPremiumUser])

  useEffect(() => {
    if (!profile) {
      return
    }

    setForm((current) => ({
      ...current,
      fullName: current.fullName || profile.displayName || `${profile.firstName || ''} ${profile.lastName || ''}`.trim(),
      email: current.email || profile.email || '',
      phone: current.phone || profile.phone || '',
      location: current.location || profile.location || '',
      targetRole: current.targetRole || profile.targetRole || profile.jobTitle || '',
      targetIndustry: current.targetIndustry || profile.targetIndustry || '',
      linkedin: current.linkedin || profile.linkedin || '',
      website: current.website || profile.website || '',
      portfolio: current.portfolio || profile.portfolio || '',
    }))
  }, [profile])

  const builderSteps = useMemo(
    () =>
      baseBuilderSteps.filter((step) =>
        form.cvMode === 'tech' ? true : step.id !== 'projects'
      ),
    [form.cvMode]
  )

  useEffect(() => {
    if (!builderSteps.some((step) => step.id === currentStep)) {
      setCurrentStep('defaults')
    }
  }, [builderSteps, currentStep])

  useEffect(() => {
    if (!selectedDraftId) {
      setPreviewHtml('')
      setPreviewError('')
      return
    }

    let active = true

    async function loadPreview() {
      setIsLoadingPreview(true)
      setPreviewError('')

      try {
        const html = await getPreviewHtml(selectedDraftId, selectedTemplate)

        if (active) {
          setPreviewHtml(normalizeEducationLocationInPreviewHtml(html))
        }
      } catch (error) {
        if (active) {
          setPreviewHtml('')
          setPreviewError(getErrorMessage(error))
        }
      } finally {
        if (active) {
          setIsLoadingPreview(false)
        }
      }
    }

    void loadPreview()

    return () => {
      active = false
    }
  }, [previewRefreshVersion, selectedDraftId, selectedTemplate])

  const selectedDraft = useMemo(
    () => savedDrafts.find((draft) => draft.id === selectedDraftId) || null,
    [savedDrafts, selectedDraftId]
  )
  const fallbackDraft = useMemo(
    () => (currentCvId ? createLocalDraftSummary(form, currentCvId) : null),
    [currentCvId, form]
  )
  const activeDraft = selectedDraft || (selectedDraftId === currentCvId ? fallbackDraft : null)
  const selectableTemplates = useMemo(() => {
    const enabledTemplates = getEnabledCvTemplates(availableTemplates)
    const visibleTemplates = enabledTemplates

    if (!selectedTemplate || visibleTemplates.some((template) => template.id === selectedTemplate)) {
      return visibleTemplates
    }

    const currentTemplate = availableTemplates.find((template) => template.id === selectedTemplate)
    return currentTemplate ? [...visibleTemplates, currentTemplate] : visibleTemplates
  }, [availableTemplates, selectedTemplate])
  const selectedTemplateOption = useMemo(
    () => availableTemplates.find((template) => template.id === selectedTemplate),
    [availableTemplates, selectedTemplate]
  )
  const isSelectedTemplateLocked = Boolean(
    selectedTemplateOption && !isCvTemplateAccessible(selectedTemplateOption, isPremiumUser)
  )
  const currentStepIndex = builderSteps.findIndex((step) => step.id === currentStep)
  const isFirstStep = currentStepIndex <= 0
  const isLastStep = currentStepIndex === builderSteps.length - 1
  const previewSummary = form.summary.trim() && form.summary.trim().toLowerCase() !== 'none' ? form.summary.trim() : ''
  const completionChecks = [
    { label: 'Experience', complete: hasCompletedExperience(form.workExperience) },
    { label: 'Education', complete: hasCompletedEducation(form.education) },
    { label: 'Skills', complete: splitLines(form.skills).length > 0 },
    { label: 'Summary', complete: Boolean(form.summary.trim()) },
  ]
  const completionPercentage = Math.round(
    (completionChecks.filter((item) => item.complete).length / completionChecks.length) * 100
  )
  const currentPayloadFingerprint = useMemo(() => getFormPayloadFingerprint(form), [form])
  const hasUnsavedChanges = !user || savedPayloadFingerprint !== currentPayloadFingerprint

  const handleTemplateChange = (value: string) => {
    const nextTemplate = selectableTemplates.find((template) => template.id === value)

    if (!nextTemplate) {
      return
    }

    setSelectedTemplate(nextTemplate.id)
    setTemplateNotice('')

    if (!isCvTemplateAccessible(nextTemplate, isPremiumUser)) {
      setTemplateNotice(`${nextTemplate.label} is a Pro template. You can preview it, but saving and downloading stay locked until you upgrade.`)
      openPremiumDialog()
      return
    }

    setSaveError('')
    setForm((current) => ({ ...current, templateId: nextTemplate.id }))
  }

  const loadDraftIntoForm = async (cvId: string, options?: { showSuccess?: boolean; resetStep?: boolean }) => {
    setSelectedDraftId(cvId)
    setCurrentCvId(cvId)
    setLastBuildCvId(user?.uid, cvId)
    setIsLoadingDraftForEdit(true)

    try {
      const draftRecord = await getBuildCv(cvId)
      const draftDetails = normalizeDraftDetails(cvId, draftRecord, availableTemplates)
      const loadedForm = normalizeDraftToForm(draftRecord, form, availableTemplates)
      setForm(loadedForm)
      setSavedPayloadFingerprint(getFormPayloadFingerprint(loadedForm))
      setSelectedTemplate(draftDetails.templateId)

      if (options?.resetStep !== false) {
        setCurrentStep('defaults')
      }

      if (options?.showSuccess) {
        setSaveSuccess('Saved CV loaded. You can edit it now.')
      }

      return draftDetails
    } finally {
      setIsLoadingDraftForEdit(false)
    }
  }

  const ensureDraftForAi = async () => {
    const payload = buildPayload(form)
    const response = currentCvId
      ? await replaceBuildCv(currentCvId, payload)
      : await createBuildCv(payload)
    const responseRecord = response && typeof response === 'object' ? (response as Record<string, unknown>) : null
    const cvId =
      responseRecord && typeof responseRecord.id === 'string'
        ? responseRecord.id
        : responseRecord && typeof responseRecord.cv_id === 'string'
          ? responseRecord.cv_id
          : currentCvId

    if (!cvId) {
      throw new Error('Unable to prepare your CV draft right now.')
    }

    setCurrentCvId(cvId)
    setSelectedDraftId(cvId)
    setLastBuildCvId(user?.uid, cvId)
    setSavedPayloadFingerprint(getFormPayloadFingerprint(form))

    return cvId
  }

  const persistGeneratedDraft = async (cvId: string, nextForm: UserCVForm) => {
    await replaceBuildCv(cvId, buildPayload(nextForm))
    setCurrentCvId(cvId)
    setSelectedDraftId(cvId)
    setLastBuildCvId(user?.uid, cvId)
    setSavedPayloadFingerprint(getFormPayloadFingerprint(nextForm))
    setPreviewRefreshVersion((current) => current + 1)
  }

  const clearTextBlockAndRefresh = async (
    updateForm: (current: UserCVForm) => UserCVForm
  ) => {
    setSaveError('')
    setSaveSuccess('')

    const nextForm = updateForm(form)
    setForm(nextForm)

    const cvId = currentCvId || selectedDraftId

    if (!user || !cvId) {
      return
    }

    try {
      await persistGeneratedDraft(cvId, nextForm)
    } catch (error) {
      setSaveError(getErrorMessage(error))
    }
  }

  const handleSaveDraft = async () => {
    if (!user) {
      setSaveError('Please sign in to save your CV.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    if (isSelectedTemplateLocked) {
      setTemplateNotice(`${selectedTemplateOption?.label || 'This'} template is a Pro template. Preview is available, but saving it requires Pro access.`)
      setSaveSuccess('')
      openPremiumDialog()
      return
    }

    if (!form.fullName.trim()) {
      setSaveError('Please add your full name before saving your CV.')
      setSaveSuccess('')
      return
    }

    if (!form.targetRole.trim()) {
      setSaveError('Please add the role you want this CV to target before saving.')
      setSaveSuccess('')
      return
    }

    if (!hasUnsavedChanges) {
      return
    }

    setIsSaving(true)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)

    try {
      const isCreatingCv = !currentCvId
      const payload = buildPayload(form)
      const response = currentCvId
        ? await replaceBuildCv(currentCvId, payload)
        : await createBuildCv(payload)
      const draftsResponse = await listBuildCvs()
      const responseRecord = response && typeof response === 'object' ? (response as Record<string, unknown>) : null
      const createdId =
        responseRecord && typeof responseRecord.id === 'string'
          ? responseRecord.id
          : responseRecord && typeof responseRecord.cv_id === 'string'
            ? responseRecord.cv_id
            : currentCvId

      const nextSavedDrafts = normalizeSavedDrafts(draftsResponse)
      setSavedDrafts(
        createdId && !nextSavedDrafts.some((draft) => draft.id === createdId)
          ? [createLocalDraftSummary(form, createdId), ...nextSavedDrafts]
          : nextSavedDrafts
      )

      if (createdId) {
        setCurrentCvId(createdId)
        setSelectedDraftId(createdId)
        setLastBuildCvId(user?.uid, createdId)
        setPreviewRefreshVersion((current) => current + 1)

        try {
          const draftDetails = normalizeDraftDetails(createdId, await getBuildCv(createdId), availableTemplates)
          setSelectedTemplate(draftDetails.templateId)
        } catch {
          setSelectedTemplate(form.templateId)
        }

        if (isCreatingCv && !profile?.hasBuiltCv) {
          void updateDoc(doc(db, 'users', user.uid), {
            hasBuiltCv: true,
            firstCvCreatedAt: serverTimestamp(),
          }).catch((error) => {
            console.error('Unable to record first CV creation:', error)
          })
        }
      }

      setSaveSuccess('CV saved successfully.')
      setSavedPayloadFingerprint(currentPayloadFingerprint)
    } catch (error) {
      if (isUnauthorizedError(error)) {
        setLoginOpen(true)
        setSaveError('Please sign in to save your CV.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const handleGenerateSummary = async () => {
    if (!user) {
      setSaveError('Please sign in to generate your summary.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    if (!form.targetRole.trim()) {
      setSaveError('Please enter the role you want to target before generating a summary.')
      setSaveSuccess('')
      return
    }

    if (!form.targetIndustry.trim()) {
      setSaveError('Please enter the target industry before generating a summary.')
      setSaveSuccess('')
      return
    }

    setIsGeneratingSummary(true)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)
    let summaryResponse: unknown = null
    let summaryReviewResponse: unknown = null
    let refreshedSummaryDraft: unknown = null

      try {
        const cvId = await ensureDraftForAi()
        const summaryPrompt = buildSummaryJobDescription(form)
        const toneInstruction = getSummaryToneInstruction(form.tone)
        summaryReviewResponse = await aiReview(cvId, {
          job_description: `${summaryPrompt}\n\n${toneInstruction}\n\nReturn only the final CV summary text.`,
        })

        let generatedSummary =
          extractGeneratedSummary(summaryReviewResponse) || extractGeneratedAssistText(summaryReviewResponse)

        if (!generatedSummary || isWeakGeneratedSummary(generatedSummary, form.tone)) {
          summaryResponse = await aiGenerateSummary(cvId, {
            job_description: `${summaryPrompt}\n\nTone instruction: ${toneInstruction}`,
            tone: form.tone,
          })

          generatedSummary = extractGeneratedSummary(summaryResponse) || extractGeneratedAssistText(summaryResponse)
        }

        if (!generatedSummary || isWeakGeneratedSummary(generatedSummary, form.tone)) {
          const refreshedDraft = await getBuildCv(cvId)
          refreshedSummaryDraft = refreshedDraft
          const refreshedForm = normalizeDraftToForm(refreshedDraft, form, availableTemplates)
          generatedSummary = refreshedForm.summary || extractGeneratedSummary(refreshedDraft)
        }

        if (!generatedSummary || isWeakGeneratedSummary(generatedSummary, form.tone)) {
          const refreshedDraft = await getBuildCv(cvId)
          refreshedSummaryDraft = refreshedDraft
          const refreshedForm = normalizeDraftToForm(refreshedDraft, form, availableTemplates)
          generatedSummary = refreshedForm.summary || extractGeneratedSummary(refreshedDraft)
        }

        if (
          !generatedSummary &&
          (
            hasAiUnavailableSignal(summaryResponse) ||
            hasAiUnavailableSignal(summaryReviewResponse) ||
            hasAiUnavailableSignal(refreshedSummaryDraft)
          )
        ) {
          throw new Error(AI_UNAVAILABLE_MESSAGE)
        }

        if (!generatedSummary) {
          throw new Error('The backend did not return a summary. Please try again.')
        }

        const weakSummary = isWeakGeneratedSummary(generatedSummary, form.tone)

        const nextForm = {
          ...form,
          summary: generatedSummary,
        }

      setForm(nextForm)
        await persistGeneratedDraft(cvId, nextForm)

        setSaveSuccess(
          weakSummary
            ? 'AI generated a short summary draft. You can edit it further before saving.'
            : `AI generated your ${form.tone} summary successfully.`
        )
      } catch (error) {
        setAiDebugInfo({
          action: 'generate-summary',
          message: getErrorMessage(error),
          step: currentStep,
          cvId: currentCvId,
          tone: form.tone,
          cvMode: form.cvMode,
          details: {
            error: error && typeof error === 'object' && 'data' in error ? (error as { data?: unknown }).data : error,
            summaryResponse,
            summaryReviewResponse,
            refreshedSummaryDraft,
          },
        })
        if (isUnauthorizedError(error)) {
          setLoginOpen(true)
          setSaveError('Please sign in to generate your summary.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setIsGeneratingSummary(false)
    }
  }

  const handleGenerateExperience = async (experienceId: string) => {
    if (!user) {
      setSaveError('Please sign in to generate responsibilities.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    setGeneratingExperienceId(experienceId)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)

    try {
      const experienceIndex = form.workExperience.findIndex((item) => item.id === experienceId)
      const experienceEntry = experienceIndex >= 0 ? form.workExperience[experienceIndex] : undefined
      if (!experienceEntry) {
        throw new Error('This experience entry could not be found.')
      }

      const cvId = await ensureDraftForAi()
      const draftBeforeSuggestion = await getBuildCv(cvId)
      const syncedDraftForm = normalizeDraftToForm(draftBeforeSuggestion, form, availableTemplates)
      const syncedExperience = syncedDraftForm.workExperience[experienceIndex]
      const effectiveExperienceId = syncedExperience?.id || experienceId

      setForm((current) => normalizeDraftToForm(draftBeforeSuggestion, current, availableTemplates))

      const suggestionResponse = await aiGenerateSuggestion(cvId, {
        suggestion_type: 'experience_bullets',
        prompt:
          'Write 4 concise, factual, CV-ready responsibility bullets for this work experience. Use plain text bullets, one per line. Do not invent tools, metrics, or achievements that are not supported by the provided context.',
        section_id: effectiveExperienceId,
        tone: form.tone,
        max_items: 5,
        context: {
          role: syncedExperience?.role || experienceEntry.role || '',
          company: syncedExperience?.company || experienceEntry.company || '',
          location: syncedExperience?.location || experienceEntry.location || '',
          startDate: syncedExperience?.startDate || experienceEntry.startDate || '',
          endDate: syncedExperience?.endDate || experienceEntry.endDate || '',
          isCurrent: syncedExperience?.isCurrent ?? experienceEntry.isCurrent,
          employmentType: syncedExperience?.employmentType || experienceEntry.employmentType || '',
          existingResponsibilities: syncedExperience?.responsibilities || experienceEntry.responsibilities || '',
          existingTechnologies: syncedExperience?.technologies || experienceEntry.technologies || '',
          targetRole: form.targetRole || '',
          targetIndustry: form.targetIndustry || '',
          cvMode: form.cvMode,
        },
        save_to_cv: false,
        save_field: 'work_experience.bullets',
      })
      let generatedResponsibilities =
        extractGeneratedAssistText(suggestionResponse) || extractExperienceResponsibilities(suggestionResponse)

      let generatedTechnologies: string[] = []

      try {
        const skillResponse = await aiSuggestSkills(cvId, {
          max_skills: 8,
        })
        generatedTechnologies = extractGeneratedSkills(skillResponse)
      } catch {
        // Fall back to refreshed draft content below if the skills helper fails.
      }

      const refreshedDraft = await getBuildCv(cvId)
      if (!generatedResponsibilities) {
        generatedResponsibilities = extractExperienceResponsibilities(refreshedDraft)
      }

      if (generatedTechnologies.length === 0) {
        generatedTechnologies = extractGeneratedSkills(refreshedDraft)
      }

      if (!generatedResponsibilities && hasAiUnavailableSignal(suggestionResponse)) {
        throw new Error(AI_UNAVAILABLE_MESSAGE)
      }

      if (!generatedResponsibilities) {
        throw new Error('The backend did not return responsibilities for this experience. Please try again.')
      }

      if (generatedTechnologies.length > 0) {
        setTechnologySuggestions((current) => ({
          ...current,
          [`experience:${effectiveExperienceId}`]: generatedTechnologies,
        }))
      }

      setForm((current) => {
        const normalized = normalizeDraftToForm(refreshedDraft, current, availableTemplates)

        return {
          ...normalized,
          workExperience: normalized.workExperience.map((item) =>
            item.id === effectiveExperienceId
              ? {
                  ...item,
                  ...(generatedResponsibilities ? { responsibilities: generatedResponsibilities } : {}),
                }
              : item
          ),
        }
      })
      setSaveSuccess('AI generated responsibilities and suggested technologies for this experience.')
      } catch (error) {
        setAiDebugInfo({
          action: 'rewrite-experience',
          message: getErrorMessage(error),
          step: currentStep,
          cvId: currentCvId,
          tone: form.tone,
          cvMode: form.cvMode,
          details: error && typeof error === 'object' && 'data' in error ? (error as { data?: unknown }).data : error,
        })
        if (isUnauthorizedError(error)) {
          setLoginOpen(true)
          setSaveError('Please sign in to generate responsibilities.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setGeneratingExperienceId(null)
    }
  }

  const handleGenerateEducationDetails = async (educationId: string) => {
    if (!user) {
      setSaveError('Please sign in to generate education details.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    const educationIndex = form.education.findIndex((item) => item.id === educationId)
    const educationEntry = educationIndex >= 0 ? form.education[educationIndex] : undefined
    if (!educationEntry) {
      return
    }

    if (!educationEntry.institution.trim() || !educationEntry.degree.trim()) {
      setSaveError('Please add at least the institution and degree before generating education details.')
      setSaveSuccess('')
      return
    }

    setGeneratingEducationId(educationId)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)
    let educationDetailsResponse: unknown = null
    let educationReviewResponse: unknown = null
    let educationRefreshedDraft: unknown = null

    try {
      const cvId = await ensureDraftForAi()
      const draftBeforeSuggestion = await getBuildCv(cvId)
      const syncedDraftForm = normalizeDraftToForm(draftBeforeSuggestion, form, availableTemplates)
      const syncedEducation = syncedDraftForm.education[educationIndex]
      const effectiveEducationId = syncedEducation?.id || educationId

      setForm((current) => normalizeDraftToForm(draftBeforeSuggestion, current, availableTemplates))

      let generatedDetails = ''
      let generatedLocation = ''
      let refreshedForm: UserCVForm | null = null

      educationDetailsResponse = await aiGenerateSuggestion(cvId, {
        suggestion_type: 'education_details',
        prompt:
          'Write concise, factual, CV-ready education details for this education entry based primarily on the Degree and Field of Study. Focus on relevant coursework, academic strengths, projects, methods, tools, or specializations that naturally fit this degree and field. Return only the education details text. Do not return JSON, markdown, code fences, headings, analysis, score, strengths, weaknesses, next steps, or commentary. Do not repeat the degree title. Do not include location in the education details because location is stored separately. Do not write a professional summary. Do not describe the candidate broadly. Do not mention work experience unless it is explicitly in the education context. Do not invent grades, awards, coursework, projects, or achievements.',
        section_id: effectiveEducationId,
        tone: form.tone,
        max_items: 4,
        context: {
          institution: syncedEducation?.institution || educationEntry.institution || '',
          degree: syncedEducation?.degree || educationEntry.degree || '',
          field: syncedEducation?.field || educationEntry.field || '',
          location: syncedEducation?.location || educationEntry.location || '',
          startDate: syncedEducation?.startDate || educationEntry.startDate || '',
          endDate: syncedEducation?.endDate || educationEntry.endDate || '',
          grade: syncedEducation?.grade || educationEntry.grade || '',
          existingDetails: syncedEducation?.details || educationEntry.details || '',
          instruction: 'Generate education-entry details only. Use the degree and field as the main source of truth. Keep location separate.',
        },
        save_to_cv: false,
        save_field: 'education.details',
      })

      generatedDetails = extractGeneratedEducationDetails(educationDetailsResponse)

      if (generatedDetails) {
        const parsedGenerated = parseEducationDetails(generatedDetails)
        generatedDetails = stripEducationLocationLines(parsedGenerated.details)
        generatedLocation = parsedGenerated.location

        if (generatedDetails && isWeakEducationDetails(generatedDetails)) {
          generatedDetails = ''
          generatedLocation = ''
        }
      }

      try {
        educationRefreshedDraft = await getBuildCv(cvId)
        refreshedForm = normalizeDraftToForm(educationRefreshedDraft, form, availableTemplates)
      } catch {
        educationRefreshedDraft = null
        refreshedForm = null
      }

      if (!generatedDetails && refreshedForm) {
        const refreshedEducation =
          refreshedForm.education[educationIndex] ||
          refreshedForm.education.find((item) => item.id === effectiveEducationId)
        generatedDetails = stripEducationLocationLines(refreshedEducation?.details || '')
        generatedLocation = refreshedEducation?.location || ''

        if (generatedDetails && isWeakEducationDetails(generatedDetails)) {
          generatedDetails = ''
          generatedLocation = ''
        }
      }

      if (
        !isUsableEducationGeneration(generatedDetails) &&
        (
          hasAiUnavailableSignal(educationDetailsResponse) ||
          hasAiUnavailableSignal(educationRefreshedDraft)
        )
      ) {
        throw new Error(AI_UNAVAILABLE_MESSAGE)
      }

      if (!isUsableEducationGeneration(generatedDetails)) {
        throw new Error('The backend did not return education details. Please try again.')
      }

      const baseForm = refreshedForm || form
      const nextForm = {
        ...baseForm,
        education: baseForm.education.map((item, index) =>
          index === educationIndex || item.id === effectiveEducationId
            ? {
                ...item,
                ...(generatedLocation ? { location: generatedLocation } : {}),
                ...(generatedDetails ? { details: generatedDetails } : {}),
              }
            : item
        ),
      }

      setForm(nextForm)
      await persistGeneratedDraft(cvId, nextForm)
      setSaveSuccess(
        generatedDetails
          ? 'AI generated education details for this entry.'
          : generatedLocation
            ? 'AI updated the education location for this entry.'
            : 'AI updated this education entry.'
      )
    } catch (error) {
      setAiDebugInfo({
        action: 'generate-education-details',
        message: getErrorMessage(error),
        step: currentStep,
        cvId: currentCvId,
        tone: form.tone,
        cvMode: form.cvMode,
        details: {
          error: error && typeof error === 'object' && 'data' in error ? (error as { data?: unknown }).data : error,
          response: educationDetailsResponse,
          reviewResponse: educationReviewResponse,
          refreshedDraft: educationRefreshedDraft,
        },
      })
      if (isUnauthorizedError(error)) {
        setLoginOpen(true)
        setSaveError('Please sign in to generate education details.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setGeneratingEducationId(null)
    }
  }

  const handleGenerateSkills = async () => {
    if (!user) {
      setSaveError('Please sign in to generate skills.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    setIsGeneratingSkills(true)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)
    let skillsResponse: unknown = null
    let fallbackSkillsResponse: unknown = null
    let refreshedSkillsDraft: unknown = null

    try {
      const cvId = await ensureDraftForAi()
      const skillsJobDescription = buildSummaryJobDescription(form)
      skillsResponse = await aiSuggestSkills(cvId, {
        job_description: skillsJobDescription,
        max_skills: form.cvMode === 'tech' ? 12 : 10,
      })

      let generatedSkills = extractGeneratedSkills(skillsResponse)

      if (generatedSkills.length === 0) {
        generatedSkills = extractGeneratedSkills(extractGeneratedAssistText(skillsResponse))
      }

      if (generatedSkills.length === 0 || isWeakGeneratedSkills(generatedSkills, form.cvMode)) {
        const refreshedDraft = await getBuildCv(cvId)
        refreshedSkillsDraft = refreshedDraft
        const refreshedForm = normalizeDraftToForm(refreshedDraft, form, availableTemplates)
        generatedSkills = splitLines(refreshedForm.skills)
      }

      if (generatedSkills.length === 0 || isWeakGeneratedSkills(generatedSkills, form.cvMode)) {
        fallbackSkillsResponse = await aiGenerateSuggestion(cvId, {
          suggestion_type: 'skills',
          prompt:
            form.cvMode === 'tech'
              ? 'Suggest 10 concise, CV-ready skills for this candidate. Focus on real technical tools, stacks, frameworks, domain skills, and professional strengths supported by the provided CV context. Return plain text skills only.'
              : 'Suggest 10 concise, CV-ready skills for this candidate. Focus on real transferable, operational, customer-facing, communication, and role-relevant strengths supported by the provided CV context. Return plain text skills only.',
          tone: form.tone,
          max_items: form.cvMode === 'tech' ? 12 : 10,
          context: {
            targetRole: form.targetRole,
            targetIndustry: form.targetIndustry,
            cvMode: form.cvMode,
            currentSkills: splitLines(form.skills),
            workExperience: form.workExperience.map((item) => ({
              role: item.role,
              company: item.company,
              responsibilities: splitLines(item.responsibilities),
              technologies: splitLines(item.technologies),
            })),
            education: form.education.map((item) => ({
              institution: item.institution,
              degree: item.degree,
              field: item.field,
              details: item.details,
            })),
          },
          save_to_cv: false,
          save_field: 'skills.skills',
        })

        generatedSkills = extractGeneratedSkills(fallbackSkillsResponse)

        if (generatedSkills.length === 0) {
          generatedSkills = extractGeneratedSkills(extractGeneratedAssistText(fallbackSkillsResponse))
        }
      }

      if (generatedSkills.length === 0 || isWeakGeneratedSkills(generatedSkills, form.cvMode)) {
        const refreshedDraft = await getBuildCv(cvId)
        refreshedSkillsDraft = refreshedDraft
        const refreshedForm = normalizeDraftToForm(refreshedDraft, form, availableTemplates)
        generatedSkills = splitLines(refreshedForm.skills)
      }

      if (
        (generatedSkills.length === 0 || isWeakGeneratedSkills(generatedSkills, form.cvMode)) &&
        (hasAiUnavailableSignal(skillsResponse) || hasAiUnavailableSignal(fallbackSkillsResponse) || hasAiUnavailableSignal(refreshedSkillsDraft))
      ) {
        throw new Error(AI_UNAVAILABLE_MESSAGE)
      }

      if (generatedSkills.length === 0 || isWeakGeneratedSkills(generatedSkills, form.cvMode)) {
        throw new Error('The backend did not return suggested skills. Please try again.')
      }

      setForm((current) => ({
        ...current,
        skills: generatedSkills.join('\n'),
      }))
      setSaveSuccess('AI generated skills for this CV.')
    } catch (error) {
      setAiDebugInfo({
        action: 'suggest-skills',
        message: getErrorMessage(error),
        step: currentStep,
        cvId: currentCvId,
        tone: form.tone,
        cvMode: form.cvMode,
        details: {
          error: error && typeof error === 'object' && 'data' in error ? (error as { data?: unknown }).data : error,
          skillsResponse,
          fallbackSkillsResponse,
          refreshedSkillsDraft,
        },
      })
      if (isUnauthorizedError(error)) {
        setLoginOpen(true)
        setSaveError('Please sign in to generate skills.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setIsGeneratingSkills(false)
    }
  }

  const handleGenerateTechnologies = async (targetType: 'experience' | 'project', itemId: string) => {
    if (!user) {
      setSaveError('Please sign in to generate technologies.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    const targetKey = `${targetType}:${itemId}`
    setGeneratingTechnologiesKey(targetKey)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)

    try {
      const cvId = await ensureDraftForAi()
      const experienceEntry = targetType === 'experience' ? form.workExperience.find((item) => item.id === itemId) : null
      const projectEntry = targetType === 'project' ? form.projects.find((item) => item.id === itemId) : null
      const response = await aiGenerateSuggestion(cvId, {
        suggestion_type: 'technologies',
        prompt:
          targetType === 'experience'
            ? 'Suggest 6 to 8 concise, CV-ready technologies, tools, platforms, or frameworks relevant to this work experience. Use only technologies supported by the provided context. Return plain text items only.'
            : 'Suggest 6 to 8 concise, CV-ready technologies, tools, platforms, or frameworks relevant to this project. Use only technologies supported by the provided context. Return plain text items only.',
        section_id: itemId,
        tone: form.tone,
        max_items: 8,
        context:
          targetType === 'experience'
            ? {
                targetType,
                targetRole: form.targetRole,
                targetIndustry: form.targetIndustry,
                cvMode: form.cvMode,
                role: experienceEntry?.role || '',
                company: experienceEntry?.company || '',
                location: experienceEntry?.location || '',
                responsibilities: splitLines(experienceEntry?.responsibilities || ''),
                technologies: splitLines(experienceEntry?.technologies || ''),
              }
            : {
                targetType,
                targetRole: form.targetRole,
                targetIndustry: form.targetIndustry,
                cvMode: form.cvMode,
                name: projectEntry?.name || '',
                role: projectEntry?.role || '',
                description: projectEntry?.description || '',
                technologies: splitLines(projectEntry?.technologies || ''),
              },
        save_to_cv: false,
        save_field: targetType === 'experience' ? 'work_experience.technologies' : 'projects.technologies',
      })

      let generatedTechnologies = extractGeneratedSkills(response)

      if (generatedTechnologies.length === 0) {
        const refreshedDraft = await getBuildCv(cvId)
        generatedTechnologies = extractGeneratedSkills(refreshedDraft)
      }

      if (generatedTechnologies.length === 0 && hasAiUnavailableSignal(response)) {
        throw new Error(AI_UNAVAILABLE_MESSAGE)
      }

      if (generatedTechnologies.length === 0) {
        throw new Error('The backend did not return technology suggestions. Please try again.')
      }

      setTechnologySuggestions((current) => ({
        ...current,
        [targetKey]: generatedTechnologies,
      }))

      setSaveSuccess('AI generated technology suggestions.')
    } catch (error) {
      setAiDebugInfo({
        action: 'generate-technologies',
        message: getErrorMessage(error),
        step: currentStep,
        cvId: currentCvId,
        tone: form.tone,
        cvMode: form.cvMode,
        details: error && typeof error === 'object' && 'data' in error ? (error as { data?: unknown }).data : error,
      })
      if (isUnauthorizedError(error)) {
        setLoginOpen(true)
        setSaveError('Please sign in to generate technologies.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setGeneratingTechnologiesKey(null)
    }
  }

  const handleGenerateProjectDescription = async (projectId: string) => {
    if (!user) {
      setSaveError('Please sign in to generate a project description.')
      setSaveSuccess('')
      setLoginOpen(true)
      return
    }

    const projectEntry = form.projects.find((item) => item.id === projectId)
    if (!projectEntry) {
      return
    }

    if (!projectEntry.name.trim() && !projectEntry.role.trim()) {
      setSaveError('Please add at least the project name or role before generating a description.')
      setSaveSuccess('')
      return
    }

    setGeneratingProjectDescriptionId(projectId)
    setSaveError('')
    setSaveSuccess('')
    setAiDebugInfo(null)

    try {
      const cvId = await ensureDraftForAi()
      const response = await aiReview(cvId, {
        job_description: `Write a concise, professional CV project description for the project ${projectEntry.name || 'this project'}${projectEntry.role ? ` where the role was ${projectEntry.role}` : ''}. Use technologies if relevant: ${projectEntry.technologies || 'not provided'}. Target role: ${form.targetRole || 'the selected role'}. Target industry: ${form.targetIndustry || 'the selected industry'}.`,
      })

      const generatedDescription = extractGeneratedAssistText(response)

      if (!generatedDescription && hasAiUnavailableSignal(response)) {
        throw new Error(AI_UNAVAILABLE_MESSAGE)
      }

      if (!generatedDescription) {
        throw new Error('The backend did not return a project description. Please try again.')
      }

      setForm((current) => ({
        ...current,
        projects: current.projects.map((item) =>
          item.id === projectId ? { ...item, description: generatedDescription } : item
        ),
      }))
      setSaveSuccess('AI generated a project description.')
    } catch (error) {
      setAiDebugInfo({
        action: 'generate-project-description',
        message: getErrorMessage(error),
        step: currentStep,
        cvId: currentCvId,
        tone: form.tone,
        cvMode: form.cvMode,
        details: error && typeof error === 'object' && 'data' in error ? (error as { data?: unknown }).data : error,
      })
      if (isUnauthorizedError(error)) {
        setLoginOpen(true)
        setSaveError('Please sign in to generate a project description.')
        return
      }
      setSaveError(getErrorMessage(error))
    } finally {
      setGeneratingProjectDescriptionId(null)
    }
  }

  const handleDownloadPreview = () => {
    if (!user) {
      setPreviewError('Please sign in to download your CV.')
      setLoginOpen(true)
      return
    }

    if (!selectedDraftId) {
      return
    }

    if (isSelectedTemplateLocked) {
      setTemplateNotice(`${selectedTemplateOption?.label || 'This'} template is a Pro template. Preview is available, but downloading is locked until you upgrade.`)
      setPreviewError(`${selectedTemplateOption?.label || 'This'} template is available for preview only on the free plan. Upgrade to download it.`)
      openPremiumDialog()
      return
    }

    void (async () => {
      setPreviewError('')
      setIsDownloadingPreview(true)

      try {
        const result = await downloadBuildCv(selectedDraftId, selectedTemplate)

        if (result.mode === 'url') {
          window.open(result.url, '_blank', 'noopener,noreferrer')
          return
        }

        const objectUrl = URL.createObjectURL(result.blob)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = result.filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(objectUrl)
      } catch (error) {
        if (isUnauthorizedError(error)) {
          setLoginOpen(true)
          setPreviewError('Please sign in to download your CV.')
          return
        }
        setPreviewError(getErrorMessage(error))
      } finally {
        setIsDownloadingPreview(false)
      }
    })()
  }

  const handleViewPreview = () => {
    if (!user) {
      setPreviewError('Please sign in to view your CV.')
      setLoginOpen(true)
      return
    }

    if (!selectedDraftId) {
      return
    }

    if (isSelectedTemplateLocked) {
      setTemplateNotice(`${selectedTemplateOption?.label || 'This'} template is a Pro template. Preview is available, but viewing the PDF in PDF Edit Hub is locked until you upgrade.`)
      setPreviewError(`${selectedTemplateOption?.label || 'This'} template is available for preview only on the free plan. Upgrade to view the PDF.`)
      openPremiumDialog()
      return
    }

    let target: ReturnType<typeof openPdfEditHubWindow> | null = null

    void (async () => {
      setPreviewError('')
      setIsViewingPreview(true)

      try {
        target = openPdfEditHubWindow('cv.pdf')
        const result = await downloadBuildCv(selectedDraftId, selectedTemplate)
        await sendPdfToPdfEditHub(target, result)
      } catch (error) {
        target?.popup.close()
        if (isUnauthorizedError(error)) {
          setLoginOpen(true)
          setPreviewError('Please sign in to view your CV.')
          return
        }
        setPreviewError(getErrorMessage(error))
      } finally {
        setIsViewingPreview(false)
      }
    })()
  }

  const goToNextStep = () => {
    if (isLastStep) return

    if (currentStep === 'certifications') {
      setForm((current) => ({
        ...current,
        certifications: current.certifications.filter((item) => !isCertificationEmpty(item)),
      }))
    }

    setCurrentStep(builderSteps[currentStepIndex + 1].id)
  }

  const goToPreviousStep = () => {
    if (isFirstStep) return
    setCurrentStep(builderSteps[currentStepIndex - 1].id)
  }

  const toggleTechnologySuggestion = (targetType: 'experience' | 'project', itemId: string, suggestion: string) => {
    const toggleLines = (value: string) => {
      const currentLines = splitLines(value)

      if (currentLines.includes(suggestion)) {
        return currentLines.filter((item) => item !== suggestion).join('\n')
      }

      return [...currentLines, suggestion].join('\n')
    }

    if (targetType === 'experience') {
      setForm((current) => ({
        ...current,
        workExperience: current.workExperience.map((item) =>
          item.id === itemId ? { ...item, technologies: toggleLines(item.technologies) } : item
        ),
      }))
      return
    }

    setForm((current) => ({
      ...current,
      projects: current.projects.map((item) =>
        item.id === itemId ? { ...item, technologies: toggleLines(item.technologies) } : item
      ),
    }))
  }

  return (
    <div className="space-y-6">
      <div className="space-y-6">
        <Card className="border-border bg-card shadow-sm">
          <div className="space-y-4 p-6">
            <div>
              <h2 className="font-serif text-2xl font-bold text-foreground">Completion progress</h2>
              <p className="mt-1 text-sm text-muted-foreground">Required sections complete</p>
            </div>

            <div className="max-w-xl">
              <div className="h-2 rounded-full bg-muted">
                <div
                  className="h-2 rounded-full bg-primary transition-all"
                  style={{ width: `${completionPercentage}%` }}
                />
              </div>
            </div>

            <div className="-mx-1 overflow-x-auto pb-1">
              <div className="flex min-w-max gap-2 px-1 sm:min-w-0 sm:flex-wrap">
              {builderSteps.map((step, index) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setCurrentStep(step.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    currentStep === step.id
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                >
                  {index + 1}. {step.label}
                </button>
              ))}
              </div>
            </div>

          </div>
        </Card>

        {isLoadingDraftForEdit ? (
          <Card className="p-6">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading your saved CV into the form...
            </div>
          </Card>
        ) : null}

        {saveError ? (
          <Card className="border-red-200 bg-red-50 p-4 dark:border-red-900/40 dark:bg-red-950/20">
            <p className="text-sm text-red-600 dark:text-red-400">{saveError}</p>
          </Card>
        ) : null}

        {saveSuccess ? (
          <Card className="border-green-200 bg-green-50 p-4 dark:border-green-900/40 dark:bg-green-950/20">
            <p className="text-sm text-green-700 dark:text-green-400">{saveSuccess}</p>
          </Card>
        ) : null}

        {aiDebugInfo ? (
          <Card className="border-amber-200 bg-amber-50 p-4 dark:border-amber-900/40 dark:bg-amber-950/20">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">AI debug info</p>
                <p className="text-xs text-amber-800 dark:text-amber-400">
                  Action: {aiDebugInfo.action} | Step: {aiDebugInfo.step} | CV ID: {aiDebugInfo.cvId || 'none'} | Tone: {aiDebugInfo.tone} | Mode: {aiDebugInfo.cvMode}
                </p>
                <p className="text-sm text-amber-900 dark:text-amber-300">{aiDebugInfo.message}</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setAiDebugInfo(null)}>
                Dismiss
              </Button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-amber-200 bg-background/70 p-3 text-xs text-foreground dark:border-amber-800">
              {safeStringifyDebug(aiDebugInfo.details)}
            </pre>
          </Card>
        ) : null}

        {currentStep === 'defaults' ? (
        <Card className="space-y-6 p-8">
          <div>
            <h2 className="mb-2 font-serif text-2xl font-bold text-foreground">Profile Defaults</h2>
            <p className="text-sm text-muted-foreground">
              These details are pulled from your profile when available. If anything is missing, you can add or edit it here before building the CV.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Full Name"
              value={form.fullName}
              onChange={(value) => setForm((current) => ({ ...current, fullName: value }))}
              placeholder="John Smith"
            />
            <Field
              label="Email"
              value={form.email}
              onChange={(value) => setForm((current) => ({ ...current, email: value }))}
              placeholder="john@example.com"
            />
            <Field
              label="Phone"
              value={form.phone}
              onChange={(value) => setForm((current) => ({ ...current, phone: value }))}
              placeholder="+44 7700 900123"
            />
            <Field
              label="Location"
              value={form.location}
              onChange={(value) => setForm((current) => ({ ...current, location: value }))}
              placeholder="City, Country"
            />
            <Field
              label="LinkedIn"
              value={form.linkedin}
              onChange={(value) => setForm((current) => ({ ...current, linkedin: value }))}
              placeholder="https://linkedin.com/in/yourname"
            />
            <Field
              label="GitHub"
              value={form.website}
              onChange={(value) => setForm((current) => ({ ...current, website: value }))}
              placeholder="https://github.com/yourname"
            />
            <div className="sm:col-span-2">
              <Field
                label="Portfolio"
                value={form.portfolio}
                onChange={(value) => setForm((current) => ({ ...current, portfolio: value }))}
                placeholder="https://portfolio.example.com"
              />
            </div>
          </div>

          <div className="space-y-3">
            <Field
              label="Target Role"
              value={form.targetRole}
              onChange={(value) => setForm((current) => ({ ...current, targetRole: value }))}
              placeholder="Software Engineer"
            />
            <div className="space-y-2">
              <p className="text-sm font-semibold text-foreground">Popular target roles</p>
              <div className="flex flex-wrap gap-2">
                {TARGET_ROLE_OPTIONS.map((role) => (
                  <button
                    key={role}
                    type="button"
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      form.targetRole === role
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-muted-foreground hover:border-primary hover:text-foreground'
                    }`}
                    onClick={() => setForm((current) => ({ ...current, targetRole: role }))}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <Field
              label="Target Industry"
              value={form.targetIndustry}
              onChange={(value) => setForm((current) => ({ ...current, targetIndustry: value }))}
              placeholder="Technology"
            />
            <div className="space-y-2">
              <p className="text-sm font-semibold text-foreground">Popular target industries</p>
              <div className="flex flex-wrap gap-2">
                {TARGET_INDUSTRY_OPTIONS.map((industry) => (
                  <button
                    key={industry}
                    type="button"
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      form.targetIndustry === industry
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-muted-foreground hover:border-primary hover:text-foreground'
                    }`}
                    onClick={() => setForm((current) => ({ ...current, targetIndustry: industry }))}
                  >
                    {industry}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border p-4">
            <div>
              <p className="font-medium text-foreground">CV Mode</p>
              <p className="text-sm text-muted-foreground">
                Technology keeps projects and tech stack fields. General removes them.
              </p>
            </div>
            <ToggleGroup
              type="single"
              value={form.cvMode}
              onValueChange={(value) => {
                if (!value) return
                setForm((current) => ({ ...current, cvMode: value as UserCVForm['cvMode'] }))
              }}
              className="flex flex-wrap gap-2"
            >
              {CV_MODE_OPTIONS.map((mode) => (
                <ToggleGroupItem key={mode.value} value={mode.value} variant="outline" className="rounded-full border px-4">
                  {mode.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </Card>
        ) : null}

        {currentStep === 'experience' ? (
        <RepeatSection
          title="Professional Experience"
          items={form.workExperience}
          addLabel="Add Experience"
          onAdd={() => setForm((current) => ({ ...current, workExperience: [...current.workExperience, createWorkExperience()] }))}
          onRemove={(id) => setForm((current) => ({ ...current, workExperience: current.workExperience.filter((item) => item.id !== id) }))}
          renderItem={(item) => (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Company" value={item.company} onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, company: value } : entry) }))} />
                <Field label="Role" value={item.role} onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, role: value } : entry) }))} />
                <Field label="Location" value={item.location} onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, location: value } : entry) }))} placeholder="London, UK" />
                <Field label="Start Date" value={item.startDate} onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, startDate: value } : entry) }))} placeholder="2022-01" />
                <Field
                  label="End Date"
                  value={item.endDate}
                  onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, endDate: value } : entry) }))}
                  placeholder={item.isCurrent ? 'Current role' : '2024-03'}
                  readOnly={item.isCurrent}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">Employment Type</p>
                <ToggleGroup
                  type="single"
                  value={item.employmentType}
                  onValueChange={(value) => {
                    if (!value) return
                    setForm((current) => ({
                      ...current,
                      workExperience: current.workExperience.map((entry) =>
                        entry.id === item.id ? { ...entry, employmentType: value } : entry
                      ),
                    }))
                  }}
                  className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
                >
                  {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
                    <ToggleGroupItem
                      key={option.value}
                      value={option.value}
                      variant="outline"
                      className="h-auto justify-center whitespace-normal rounded-xl border px-3 py-2 text-center text-xs sm:rounded-full sm:px-4 sm:text-sm"
                    >
                      {option.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <label className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-4 py-3">
                <input
                  type="checkbox"
                  checked={item.isCurrent}
                  onChange={(e) =>
                    setForm((current) => ({
                      ...current,
                      workExperience: current.workExperience.map((entry) =>
                        entry.id === item.id
                          ? { ...entry, isCurrent: e.target.checked, endDate: e.target.checked ? '' : entry.endDate }
                          : entry
                      ),
                    }))
                  }
                />
                <span className="text-sm font-medium text-foreground">I currently work here</span>
              </label>
              <TextBlock
                label="Responsibilities"
                value={item.responsibilities}
                onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, responsibilities: value } : entry) }))}
                placeholder="Describe what you were responsible for."
                actionLabel={generatingExperienceId === item.id ? 'Generating...' : 'Generate with AI'}
                onAction={() => handleGenerateExperience(item.id)}
                onClear={() => void clearTextBlockAndRefresh((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, responsibilities: '' } : entry) }))}
                actionDisabled={generatingExperienceId !== null && generatingExperienceId !== item.id}
                clearDisabled={generatingExperienceId !== null && generatingExperienceId !== item.id}
              />
              {form.cvMode === 'tech' ? (
                <div className="space-y-3">
                  {technologySuggestions[`experience:${item.id}`]?.length ? (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-foreground">Suggested technologies</p>
                      <div className="flex flex-wrap gap-2">
                        {technologySuggestions[`experience:${item.id}`].map((suggestion) => {
                          const selected = splitLines(item.technologies).includes(suggestion)

                          return (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => toggleTechnologySuggestion('experience', item.id, suggestion)}
                              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                                selected
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                              }`}
                            >
                              {suggestion}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}
                  <TextBlock
                    label="Technologies"
                    value={item.technologies}
                    onChange={(value) => setForm((current) => ({ ...current, workExperience: current.workExperience.map((entry) => entry.id === item.id ? { ...entry, technologies: value } : entry) }))}
                    placeholder="One per line, e.g. React, TypeScript, Firebase. AI suggestions appear here after generating responsibilities."
                  />
                </div>
              ) : null}
            </div>
          )}
        />
        ) : null}

        {currentStep === 'education' ? (
        <RepeatSection
          title="Education"
          items={form.education}
          addLabel="Add Another Education"
          onAdd={() => setForm((current) => ({ ...current, education: [...current.education, createEducation()] }))}
          onRemove={(id) => setForm((current) => ({ ...current, education: current.education.filter((item) => item.id !== id) }))}
          renderItem={(item) => (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Institution" value={item.institution} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? updateEducationIdentityField(entry, 'institution', value) : entry) }))} placeholder="University Name" />
                <Field label="Degree" value={item.degree} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? updateEducationIdentityField(entry, 'degree', value) : entry) }))} placeholder="MSc / BSc" />
                <Field label="Field of Study" value={item.field} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? updateEducationIdentityField(entry, 'field', value) : entry) }))} placeholder="Data Science" />
                <Field label="Location" value={item.location} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? { ...entry, location: value } : entry) }))} placeholder="London, UK" />
                <Field label="Start Date" value={item.startDate} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? { ...entry, startDate: value } : entry) }))} placeholder="2022-02" />
                <Field label="End Date" value={item.endDate} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? { ...entry, endDate: value } : entry) }))} placeholder="2023-01" />
                <Field label="Grade" value={item.grade} onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? { ...entry, grade: value } : entry) }))} placeholder="First Class / 3.8 GPA" />
              </div>
              <TextBlock
                label="Education Details"
                value={item.details}
                onChange={(value) => setForm((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? { ...entry, details: value } : entry) }))}
                placeholder=""
                actionLabel={generatingEducationId === item.id ? 'Generating...' : 'Generate with AI'}
                onAction={() => handleGenerateEducationDetails(item.id)}
                onClear={() => void clearTextBlockAndRefresh((current) => ({ ...current, education: current.education.map((entry) => entry.id === item.id ? { ...entry, details: '' } : entry) }))}
                actionDisabled={generatingEducationId !== null && generatingEducationId !== item.id}
                clearDisabled={generatingEducationId !== null && generatingEducationId !== item.id}
              />
            </div>
          )}
        />
        ) : null}

        {currentStep === 'skills' ? (
        <Card className="space-y-6 p-8">
          <div>
            <h2 className="mb-2 font-serif text-2xl font-bold text-foreground">Skills</h2>
            <p className="text-sm text-muted-foreground">
              {form.cvMode === 'tech' ? 'Build a tightly focused list that matches your experience and target role.' : 'Add one skill per line.'}
            </p>
          </div>
          {form.cvMode === 'tech' ? (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-foreground">Suggested skills</p>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_TECH_SKILL_SUGGESTIONS.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800 transition hover:bg-blue-100"
                    onClick={() =>
                      setForm((current) => {
                        const currentSkills = splitLines(current.skills)
                        if (currentSkills.includes(skill)) {
                          return current
                        }

                        return {
                          ...current,
                          skills: [...currentSkills, skill].join('\n'),
                        }
                      })
                    }
                  >
                    {skill}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <TextBlock
            label="Skills"
            value={form.skills}
            onChange={(value) => setForm((current) => ({ ...current, skills: value }))}
            placeholder={
              form.cvMode === 'tech'
                ? 'React\nTypeScript\nStakeholder Management'
                : 'Customer Service\nCommunication\nTeamwork'
            }
            actionLabel={isGeneratingSkills ? 'Generating...' : 'Generate with AI'}
            onAction={handleGenerateSkills}
            actionDisabled={isGeneratingSkills}
            onClear={() => void clearTextBlockAndRefresh((current) => ({ ...current, skills: '' }))}
            clearDisabled={isGeneratingSkills}
          />
        </Card>
        ) : null}

        {currentStep === 'projects' ? (
        <RepeatSection
          title="Projects"
          items={form.projects}
          addLabel="Add Another Project"
          onAdd={() => setForm((current) => ({ ...current, projects: [...current.projects, createProject()] }))}
          onRemove={(id) => setForm((current) => ({ ...current, projects: current.projects.filter((item) => item.id !== id) }))}
          renderItem={(item) => (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Project Name" value={item.name} onChange={(value) => setForm((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, name: value } : entry) }))} />
                <Field label="Role" value={item.role} onChange={(value) => setForm((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, role: value } : entry) }))} />
                <div className="sm:col-span-2">
                  <Field label="Project Link" value={item.link} onChange={(value) => setForm((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, link: value } : entry) }))} />
                </div>
              </div>
              <TextBlock
                label="Description"
                value={item.description}
                onChange={(value) => setForm((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, description: value } : entry) }))}
                placeholder="Describe what the project was, what you built, and the impact."
                actionLabel={generatingProjectDescriptionId === item.id ? 'Generating...' : 'Generate with AI'}
                onAction={() => handleGenerateProjectDescription(item.id)}
                actionDisabled={generatingProjectDescriptionId !== null && generatingProjectDescriptionId !== item.id}
                onClear={() => void clearTextBlockAndRefresh((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, description: '' } : entry) }))}
                clearDisabled={generatingProjectDescriptionId !== null && generatingProjectDescriptionId !== item.id}
              />
              <div className="space-y-3">
                {technologySuggestions[`project:${item.id}`]?.length ? (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-foreground">Suggested technologies</p>
                    <div className="flex flex-wrap gap-2">
                      {technologySuggestions[`project:${item.id}`].map((suggestion) => {
                        const selected = splitLines(item.technologies).includes(suggestion)

                        return (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => toggleTechnologySuggestion('project', item.id, suggestion)}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                              selected
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                            }`}
                          >
                            {suggestion}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
                <TextBlock
                  label="Technologies"
                  value={item.technologies}
                  onChange={(value) => setForm((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, technologies: value } : entry) }))}
                  placeholder={'Next.js\nFirebase\nTailwind CSS'}
                  actionLabel={generatingTechnologiesKey === `project:${item.id}` ? 'Generating...' : 'Generate with AI'}
                  onAction={() => handleGenerateTechnologies('project', item.id)}
                  actionDisabled={generatingTechnologiesKey !== null && generatingTechnologiesKey !== `project:${item.id}`}
                  onClear={() => void clearTextBlockAndRefresh((current) => ({ ...current, projects: current.projects.map((entry) => entry.id === item.id ? { ...entry, technologies: '' } : entry) }))}
                  clearDisabled={generatingTechnologiesKey !== null && generatingTechnologiesKey !== `project:${item.id}`}
                />
              </div>
            </div>
          )}
        />
        ) : null}

        {currentStep === 'certifications' ? (
        <RepeatSection
          title="Certifications"
          items={form.certifications}
          addLabel="Add Another Certification"
          onAdd={() => setForm((current) => ({ ...current, certifications: [...current.certifications, createCertification()] }))}
          onRemove={(id) => setForm((current) => ({ ...current, certifications: current.certifications.filter((item) => item.id !== id) }))}
          renderItem={(item) => (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Certification Name" value={item.name} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, name: value } : entry) }))} />
                <Field label="Issuer" value={item.issuer} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, issuer: value } : entry) }))} />
                <Field label="Issue Date" value={item.issueDate} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, issueDate: value } : entry) }))} />
                <Field label="Expiry Date" value={item.expiryDate} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, expiryDate: value } : entry) }))} />
                <Field label="Credential ID" value={item.credentialId} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, credentialId: value } : entry) }))} />
                <Field label="Credential URL" value={item.credentialUrl} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, credentialUrl: value } : entry) }))} />
              </div>
              <TextBlock label="Notes" value={item.notes} onChange={(value) => setForm((current) => ({ ...current, certifications: current.certifications.map((entry) => entry.id === item.id ? { ...entry, notes: value } : entry) }))} placeholder="Optional notes about the certification." />
            </div>
          )}
        />
        ) : null}

        {currentStep === 'additional' ? (
        <RepeatSection
          title="Additional Sections"
          items={form.additionalSections}
          addLabel="Add Another Section"
          onAdd={() => setForm((current) => ({ ...current, additionalSections: [...current.additionalSections, createAdditionalSection()] }))}
          onRemove={(id) => setForm((current) => ({ ...current, additionalSections: current.additionalSections.filter((item) => item.id !== id) }))}
          renderItem={(item) => (
            <div className="space-y-4">
              <Field label="Section Title" value={item.title} onChange={(value) => setForm((current) => ({ ...current, additionalSections: current.additionalSections.map((entry) => entry.id === item.id ? { ...entry, title: value } : entry) }))} />
              <TextBlock label="Section Content" value={item.content} onChange={(value) => setForm((current) => ({ ...current, additionalSections: current.additionalSections.map((entry) => entry.id === item.id ? { ...entry, content: value } : entry) }))} />
            </div>
          )}
        />
        ) : null}

        {currentStep === 'summary' ? (
        <Card className="space-y-6 p-8">
          <div>
            <h2 className="mb-2 font-serif text-2xl font-bold text-foreground">Summary</h2>
            <p className="text-sm text-muted-foreground">
              Finalize a professional summary informed by your profile defaults, experience, education, skills, and target role.
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-5">
            <p className="mb-3 text-sm font-semibold text-foreground">Profile defaults</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target Role</p>
                <p className="mt-1 font-medium text-foreground">{form.targetRole || 'Update this in My Profile'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Industry</p>
                <p className="mt-1 font-medium text-foreground">{form.targetIndustry || 'Update this in My Profile'}</p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-semibold text-foreground">Summary Tone</p>
            <ToggleGroup
              type="single"
              value={form.tone}
              onValueChange={(value) => {
                if (!value) return
                setForm((current) => ({ ...current, tone: value as ToneType }))
              }}
              className="flex flex-wrap gap-2"
            >
              {COVER_LETTER_TONE_OPTIONS.map((tone) => (
                <ToggleGroupItem key={tone.value} value={tone.value} variant="outline" className="rounded-full border px-4">
                  {tone.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="rounded-lg border border-border p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold text-foreground">Personal Summary</h3>
                <p className="text-sm text-muted-foreground">
                  This summary is generated by AI and is the only summary text sent into the CV payload.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isGeneratingSummary || !form.summary.trim()}
                  onClick={() => void clearTextBlockAndRefresh((current) => ({ ...current, summary: '' }))}
                >
                  <X className="mr-2 h-4 w-4" />
                  Clear
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleGenerateSummary} disabled={isGeneratingSummary}>
                  {isGeneratingSummary ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    'Generate Summary with AI'
                  )}
                </Button>
              </div>
            </div>

            <div className="mt-4">
              <Textarea
                value={form.summary}
                onChange={(e) => setForm((current) => ({ ...current, summary: e.target.value }))}
                placeholder="No summary generated yet. Add your target role and industry in My Profile, then click the AI button."
                className="min-h-32"
              />
            </div>
          </div>
        </Card>
        ) : null}

        {currentStep === 'save' ? (
        <Card className="space-y-6 p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-2xl font-bold text-foreground">Save & Preview</h2>
              <p className="text-sm text-muted-foreground">
                Save your CV, choose the template, and preview the backend-generated HTML before downloading.
              </p>
            </div>
            <Button type="button" onClick={handleSaveDraft} disabled={isSaving || !hasUnsavedChanges}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" />
                    {hasUnsavedChanges ? 'Save CV' : 'Saved'}
                  </>
                )}
              </Button>
          </div>

          <div className="grid gap-6 xl:grid-cols-[20rem_minmax(0,1fr)]">
            <div className="space-y-4 rounded-xl border border-border p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-serif text-lg font-bold text-foreground">Template & Download</h3>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!selectedDraftId || isViewingPreview || isDownloadingPreview || isSelectedTemplateLocked}
                    onClick={handleViewPreview}
                  >
                    {isViewingPreview ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
                    View CV
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!selectedDraftId || isDownloadingPreview || isViewingPreview || isSelectedTemplateLocked}
                    onClick={handleDownloadPreview}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    {isDownloadingPreview ? 'Downloading...' : 'Download CV'}
                  </Button>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-foreground">Template</label>
                <Select
                  value={selectedTemplate}
                  onValueChange={handleTemplateChange}
                  disabled={!selectedDraftId}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose a template" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectableTemplates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        <div className="flex items-center gap-2">
                          <span>{template.label}</span>
                          {template.accessLevel === 'pro' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                              <Crown className="h-3 w-3" />
                              Pro
                            </span>
                          ) : null}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {activeDraft ? (
                <div className="rounded-lg border border-border px-4 py-3">
                  <div className="mb-1 flex items-center gap-2">
                    <Eye className="h-4 w-4 text-primary" />
                    <p className="text-sm font-semibold text-foreground">Current saved CV</p>
                  </div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">{activeDraft?.status}</p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Save your CV to enable backend preview and download.
                </p>
              )}

              {isSelectedTemplateLocked ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  Preview is enabled for this Pro template, but saving and downloading it require Pro access.
                </div>
              ) : null}

              {templateNotice ? <p className="text-sm text-amber-700">{templateNotice}</p> : null}

              <p className="text-xs text-muted-foreground">
                This downloads the generated CV from the backend using the selected template.
              </p>

              {previewError ? <p className="text-sm text-red-600">{previewError}</p> : null}
            </div>

            <div className="space-y-4 rounded-xl border border-border p-5">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">HTML Preview</h3>
                <p className="text-sm text-muted-foreground">
                  Preview the backend-generated CV layout with your selected template.
                </p>
              </div>

              {isLoadingPreview ? (
                <div className="flex min-h-72 items-center justify-center rounded-lg border border-border bg-muted/40">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : previewHtml ? (
                <iframe
                  title="CV preview"
                  srcDoc={previewHtml}
                  className="min-h-[40rem] w-full rounded-lg border border-border bg-white"
                />
              ) : (
                <div className="rounded-lg border border-dashed border-border px-4 py-16 text-center text-sm text-muted-foreground">
                  Your generated CV preview will appear here once your CV is saved.
                </div>
              )}
            </div>
          </div>
        </Card>
        ) : null}

        <Card className="p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">{builderSteps[currentStepIndex].label}</p>
              <p className="text-sm text-muted-foreground">
                {isLastStep
                  ? 'Save the CV, then review the HTML preview below.'
                  : 'Move through each section with the step controls below.'}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={goToPreviousStep} disabled={isFirstStep}>
                Previous
              </Button>
              <Button type="button" onClick={goToNextStep} disabled={isLastStep}>
                Next
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {false ? (
      <div className="space-y-6">
        <Card className="sticky top-20 p-6">
          <h3 className="mb-4 font-serif text-lg font-bold text-foreground">Live Preview</h3>
          {form.fullName ? (
            <div className="space-y-4">
              <div>
                <h4 className="font-serif text-lg font-bold text-foreground">{form.fullName}</h4>
                <p className="text-sm text-muted-foreground">
                  {form.targetRole || 'Target role'}{form.targetIndustry ? ` • ${form.targetIndustry}` : ''}
                </p>
                {form.location && <p className="text-sm text-muted-foreground">{form.location}</p>}
              </div>

              {previewSummary ? <p className="text-sm text-muted-foreground">{previewSummary}</p> : null}

              {splitLines(form.skills).length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {splitLines(form.skills).map((skill) => (
                    <Badge key={skill} variant="outline" className="text-xs">
                      {skill}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Fill in your details and this panel will preview the user-facing CV content.
            </p>
          )}

          <div className="mt-6 border-t border-border pt-6">
            <div className="mb-4">
              <h3 className="font-serif text-lg font-bold text-foreground">Completion Progress</h3>
              <p className="text-sm text-muted-foreground">{completionPercentage}% of required sections complete</p>
            </div>

            <div className="space-y-3">
              {completionChecks.map((item) => (
                <div key={item.label} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                  <span className="text-sm font-medium text-foreground">{item.label}</span>
                  <Badge variant={item.complete ? 'default' : 'outline'}>
                    {item.complete ? 'Complete' : 'Pending'}
                  </Badge>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 border-t border-border pt-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="font-serif text-lg font-bold text-foreground">Template & Download</h3>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" size="sm" variant="outline" disabled={!previewHtml || isViewingPreview || isDownloadingPreview} onClick={handleViewPreview}>
                  {isViewingPreview ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
                  View CV
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={!previewHtml || isDownloadingPreview || isViewingPreview} onClick={handleDownloadPreview}>
                  <Download className="mr-2 h-4 w-4" />
                  Print / Save as PDF
                </Button>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-semibold text-foreground">Template</label>
                <Select value={selectedTemplate} onValueChange={handleTemplateChange} disabled={!selectedDraftId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose a template" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectableTemplates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        <div className="flex items-center gap-2">
                          <span>{template.label}</span>
                          {template.accessLevel === 'pro' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                              <Crown className="h-3 w-3" />
                              Pro
                            </span>
                          ) : null}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {activeDraft ? (
                <div className="rounded-lg border border-border px-4 py-3">
                  <div className="mb-1 flex items-center gap-2">
                    <Eye className="h-4 w-4 text-primary" />
                    <p className="text-sm font-semibold text-foreground">Current saved CV</p>
                  </div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">{activeDraft?.status}</p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Save your CV to load the backend-generated preview and download action.
                </p>
              )}

              <p className="text-xs text-muted-foreground">
                The backend currently provides HTML preview output, so this action opens the browser print flow where you can save the CV as a PDF.
              </p>

              {previewError ? <p className="text-sm text-red-600">{previewError}</p> : null}

              {isLoadingPreview ? (
                <div className="flex min-h-56 items-center justify-center rounded-lg border border-border bg-muted/40">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : previewHtml ? (
                <iframe
                  title="CV preview"
                  srcDoc={previewHtml}
                  className="min-h-[28rem] w-full rounded-lg border border-border bg-white"
                />
              ) : (
                <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                  Your generated CV preview will appear here once your CV is saved.
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
      ) : null}
      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        title="Sign in to use Build CV"
        description="Sign in to save, preview, download, and manage your CV."
        onSuccess={() => {
          setLoginOpen(false)
          setSaveError('')
          setPreviewError('')
        }}
      />
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  readOnly = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  readOnly?: boolean
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-foreground">{label}</label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className={readOnly ? 'bg-muted/40' : undefined}
      />
    </div>
  )
}

function TextBlock({
  label,
  value,
  onChange,
  placeholder,
  actionLabel,
  onAction,
  clearLabel,
  onClear,
  actionDisabled = false,
  clearDisabled = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  actionLabel?: string
  onAction?: () => void | Promise<void>
  clearLabel?: string
  onClear?: () => void | Promise<void>
  actionDisabled?: boolean
  clearDisabled?: boolean
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className="block text-sm font-semibold text-foreground">{label}</label>
        <div className="flex items-center gap-2">
          {onClear ? (
            <Button type="button" variant="destructive" size="sm" onClick={onClear} disabled={clearDisabled}>
              {clearLabel || 'Clear'}
            </Button>
          ) : null}
          {onAction ? (
            <Button
              type="button"
              size="sm"
              onClick={onAction}
              disabled={actionDisabled}
              className="bg-green-600 text-white hover:bg-green-700 focus-visible:ring-green-200 dark:bg-green-600 dark:hover:bg-green-700"
            >
              {actionLabel || 'Generate with AI'}
            </Button>
          ) : null}
        </div>
      </div>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="min-h-24" />
    </div>
  )
}

function RepeatSection<T extends { id: string }>({
  title,
  items,
  addLabel,
  onAdd,
  onRemove,
  renderItem,
}: {
  title: string
  items: T[]
  addLabel: string
  onAdd: () => void
  onRemove: (id: string) => void
  renderItem: (item: T) => React.ReactNode
}) {
  return (
    <Card className="space-y-6 p-5 sm:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="font-serif text-2xl font-bold text-foreground">{title}</h2>
        <Button type="button" variant="outline" onClick={onAdd} className="w-full sm:w-auto">
          <Plus className="mr-2 h-4 w-4" />
          {addLabel}
        </Button>
      </div>

      <div className="space-y-6">
        {items.map((item) => (
          <div key={item.id} className="space-y-4 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold text-foreground">{title}</h3>
              {items.length > 1 && (
                <button type="button" className="text-red-500 hover:text-red-700" onClick={() => onRemove(item.id)}>
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {renderItem(item)}
          </div>
        ))}
      </div>
    </Card>
  )
}
