'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import {
  ArrowLeft,
  Check,
  Download,
  Eye,
  FileStack,
  Loader2,
  RefreshCcw,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react'

import { LoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Badge } from '@/components/ui/badge'
import { db } from '@/lib/firebase'
import { getErrorMessage } from '@/lib/api-utils'
import { getLastBuildCvId } from '@/lib/build-cv-cache'
import { normalizeWebToolErrorMessage } from '@/lib/web-error-messages'
import {
  DEFAULT_CV_TEMPLATES,
  getAccessibleCvTemplates,
  normalizeCvTemplateId,
  normalizeCvToolConfig,
  type CvTemplateOption,
} from '@/lib/cv-templates'
import { getBuildCv, listBuildCvs } from '@/lib/services/build-cv-service'
import {
  analyzeJobFit,
  applyRewrites,
  downloadFinalOptimizedCvPdf,
  extractCvText,
  getFinalPreviewHtml,
  getOptimizeHistory,
  rewriteSections,
  saveOptimizeState,
  type OptimizeRewriteStyle,
  type OptimizeRewriteTone,
} from '@/lib/services/cv-service'
import { getWallet, type WalletResponse } from '@/lib/services/shop-service'
import { checkToolUsageAllowance, getToolUsageStatus, recordSuccessfulToolUsage } from '@/lib/tool-usage'
import { usePremium } from '@/lib/premium-context'
import { openPdfEditHubWindow, sendPdfToPdfEditHub } from '@/lib/pdfedithub-handoff'
import { useUserAuth } from '@/lib/user-auth-context'

type OptimizeSourceType = 'optimized' | 'build' | 'upload'

interface OptimizeSettingsState {
  showSuggestions: boolean
  rewriteFlow: boolean
  strictGrounding: boolean
  showParsedCv: boolean
  showMatchDetails: boolean
  rewriteTone: OptimizeRewriteTone
  rewriteStyle: OptimizeRewriteStyle
}

interface SavedBuildCvSource {
  id: string
  label: string
  summary: string
  cvText: string
  structuredCv: Record<string, unknown>
  rawDraft: Record<string, unknown>
}

interface OptimizeHistoryState {
  jobDescription: string
  normalizedCv: Record<string, unknown> | null
  jobAnalysis: Record<string, unknown> | null
  matchReport: Record<string, unknown> | null
  suggestions: Record<string, unknown>[]
  selectedSuggestionIds: string[]
  rewrites: Record<string, unknown>[]
  acceptedRewriteIds: string[]
  rejectedRewriteIds: string[]
  editedRewrites: Record<string, string>
  finalStructuredCv: Record<string, unknown> | null
  finalRenderText: string
  finalTemplateId: string | null
  savedAt: string
  targetRole: string
}

interface OptimizerProgressStep {
  id: 'source' | 'job' | 'analysis' | 'rewrites' | 'preview'
  label: string
  description: string
  completed: boolean
  active: boolean
  enabled: boolean
}

const DEFAULT_SETTINGS: OptimizeSettingsState = {
  showSuggestions: true,
  rewriteFlow: true,
  strictGrounding: true,
  showParsedCv: true,
  showMatchDetails: true,
  rewriteTone: 'professional',
  rewriteStyle: 'ATS-safe',
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return null
}

function readRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function readStringArray(value: unknown) {
  return readArray(value)
    .map((item) => readString(item))
    .filter(Boolean)
}

function readTextList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .flatMap((item) => readTextList(item))
      .filter(Boolean)
  }

  const text = readApiText(value)
  if (!text) {
    return []
  }

  const trimmed = text.trim()
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const quotedItems = [...trimmed.matchAll(/['"]([^'"]+)['"]/g)]
      .map((match) => match[1]?.trim() || '')
      .filter(Boolean)

    if (quotedItems.length > 0) {
      return quotedItems
    }
  }

  return trimmed
    .split(/\r?\n/)
    .map((item) => item.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
}

function pickFirstTextList(...values: unknown[]) {
  for (const value of values) {
    const candidate = readTextList(value)
    if (candidate.length > 0) {
      return candidate
    }
  }

  return []
}

function formatTextListValue(value: unknown) {
  return readTextList(value).join('\n')
}

function escapeHtmlText(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function decodeBasicHtmlText(value: string) {
  return value
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&amp;/g, '&')
}

function sanitizeArrayLiteralHtml(value: string) {
  return value.replace(/<li([^>]*)>\s*(\[[\s\S]*?\])\s*<\/li>/g, (match, attributes: string, literal: string) => {
    const items = readTextList(decodeBasicHtmlText(literal))

    if (items.length === 0) {
      return match
    }

    return items.map((item) => `<li${attributes}>${escapeHtmlText(item)}</li>`).join('')
  })
}

function readRecordArray(value: unknown) {
  return readArray(value)
    .map((item) => readRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
}

function pickFirstString(...values: unknown[]) {
  for (const value of values) {
    const candidate = readString(value)
    if (candidate) {
      return candidate
    }
  }

  return ''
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
    readApiText(record.text) ||
    readApiText(record.content) ||
    readApiText(record.rewritten) ||
    readApiText(record.rewritten_text) ||
    readApiText(record.rewrite_text) ||
    readApiText(record.suggested_change) ||
    readApiText(record.suggested_text) ||
    readApiText(record.new_text) ||
    readApiText(record.new_content) ||
    readApiText(record.replacement) ||
    readApiText(record.replacement_text) ||
    readApiText(record.optimized_text) ||
    readApiText(record.optimized_content) ||
    readApiText(record.improved_text) ||
    readApiText(record.improved_version) ||
    readApiText(record.after) ||
    readApiText(record.proposed) ||
    readApiText(record.proposal) ||
    readApiText(record.requirement) ||
    readApiText(record.title) ||
    readApiText(record.name) ||
    readApiText(record.notes)
  )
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

function pickFirstRecordArray(...values: unknown[]) {
  for (const value of values) {
    const candidate = readRecordArray(value)
    if (candidate.length > 0) {
      return candidate
    }
  }

  return []
}

function pickFirstStringArray(...values: unknown[]) {
  for (const value of values) {
    const candidate = readStringArray(value)
    if (candidate.length > 0) {
      return candidate
    }
  }

  return []
}

function toTitleCase(value: string) {
  if (!value.trim()) {
    return ''
  }

  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase()

      if (['ai', 'ats', 'cv', 'api', 'pdf', 'url', 'uk', 'us'].includes(lower)) {
        return lower.toUpperCase()
      }

      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

function formatReadableLabel(value: unknown) {
  const text = readApiText(value)
  if (!text) {
    return ''
  }

  return /^[a-z0-9_\s-]+$/i.test(text) ? toTitleCase(text) : text
}

function normalizeSavedDraftIds(value: unknown) {
  const candidates = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? [
          ...readArray((value as { items?: unknown[] }).items),
          ...readArray((value as { results?: unknown[] }).results),
          ...readArray((value as { build_cvs?: unknown[] }).build_cvs),
          ...readArray((value as { cvs?: unknown[] }).cvs),
        ]
      : []

  return candidates
    .map((item) => {
      const record = readRecord(item)
      return record ? pickFirstString(record.id, record.cv_id) : ''
    })
    .filter(Boolean)
}

function flattenToLines(value: unknown, lines: string[]) {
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
    value.forEach((item) => flattenToLines(item, lines))
    return
  }

  if (typeof value === 'object') {
    Object.values(value as Record<string, unknown>).forEach((item) => flattenToLines(item, lines))
  }
}

function stringifyStructuredCv(value: unknown) {
  const lines: string[] = []
  flattenToLines(value, lines)
  return lines.join('\n').trim()
}

function normalizeSavedBuildCvSource(cvId: string, value: unknown): SavedBuildCvSource {
  const record = readRecord(value) || {}
  const personalInfo = readRecord(record.personal_info) || {}
  const target = readRecord(record.target) || {}
  const skills = readRecord(record.skills) || {}
  const workExperience = readRecordArray(record.work_experience)
  const education = readRecordArray(record.education)
  const projects = readRecordArray(record.projects)
  const certifications = readRecordArray(record.certifications)
  const additionalSections = readRecordArray(record.additional_sections)
  const normalizedProjects = projects.map((entry) => {
    const descriptionText = pickFirstString(entry.description_final, entry.description_ai, entry.description_raw, entry.description)
    const bullets = pickFirstTextList(entry.final_bullets, entry.ai_generated_bullets, entry.bullets, descriptionText)

    return {
      name: readString(entry.name) || undefined,
      role: readString(entry.role) || undefined,
      description: bullets.length <= 1 ? descriptionText || undefined : undefined,
      bullets,
      technologies: readStringArray(entry.technologies),
      link: readString(entry.link) || undefined,
    }
  })

  const summary =
    pickFirstString(target.summary_final, target.summary_ai, target.summary_raw, target.summary) ||
    'Your latest Build CV draft is ready to optimize.'

  const cvText = [
    [readString(personalInfo.full_name), readString(personalInfo.email), readString(personalInfo.phone), readString(personalInfo.location)]
      .filter(Boolean)
      .join(' | '),
    summary,
    ...workExperience.map((entry) =>
      [
        [readString(entry.role), readString(entry.company)].filter(Boolean).join(' - '),
        ...pickFirstStringArray(entry.final_bullets, entry.ai_generated_bullets, entry.responsibilities_raw, entry.bullets),
      ]
        .filter(Boolean)
        .join('\n')
    ),
    ...education.map((entry) =>
      [
        [readString(entry.degree), readString(entry.institution)].filter(Boolean).join(' - '),
        pickFirstString(entry.details_final, entry.details_ai, entry.details_raw, entry.details),
      ]
        .filter(Boolean)
        .join('\n')
    ),
    ...normalizedProjects.map((entry) =>
      [
        [readString(entry.name), readString(entry.role)].filter(Boolean).join(' - '),
        ...readTextList(entry.bullets),
        readStringArray(entry.technologies).join(', '),
      ]
        .filter(Boolean)
        .join('\n')
    ),
    ...certifications.map((entry) =>
      [
        [readString(entry.name), readString(entry.issuer)].filter(Boolean).join(' - '),
        pickFirstString(entry.notes_final, entry.notes_ai, entry.notes_raw, entry.notes),
      ]
        .filter(Boolean)
        .join('\n')
    ),
    ...additionalSections.map((entry) =>
      [readString(entry.title), pickFirstString(entry.content_final, entry.content_ai, entry.content_raw, entry.content)].filter(Boolean).join('\n')
    ),
    pickFirstStringArray(skills.skills, skills.skills_final, skills.skills_ai_suggested, skills.skills_raw).join(', '),
  ]
    .filter(Boolean)
    .join('\n\n')

  const structuredCv: Record<string, unknown> = {
    full_name: readString(personalInfo.full_name) || undefined,
    email: readString(personalInfo.email) || undefined,
    phone: readString(personalInfo.phone) || undefined,
    location: readString(personalInfo.location) || undefined,
    linkedin: readString(personalInfo.linkedin) || undefined,
    portfolio: readString(personalInfo.portfolio) || undefined,
    summary: summary || undefined,
    experience: workExperience.map((entry) => ({
      company: readString(entry.company) || undefined,
      role: readString(entry.role) || undefined,
      location: readString(entry.location) || undefined,
      start_date: readString(entry.start_date) || undefined,
      end_date: readString(entry.end_date) || undefined,
      employment_type: readString(entry.employment_type) || undefined,
      bullets: pickFirstStringArray(entry.final_bullets, entry.ai_generated_bullets, entry.responsibilities_raw, entry.bullets),
      technologies: readStringArray(entry.technologies),
    })),
    education: education.map((entry) => ({
      institution: readString(entry.institution) || undefined,
      degree: readString(entry.degree) || undefined,
      field: readString(entry.field) || undefined,
      start_date: readString(entry.start_date) || undefined,
      end_date: readString(entry.end_date) || undefined,
      grade: readString(entry.grade) || undefined,
      details: pickFirstString(entry.details_final, entry.details_ai, entry.details_raw, entry.details) || undefined,
    })),
    skills: pickFirstStringArray(skills.skills, skills.skills_final, skills.skills_ai_suggested, skills.skills_raw),
    projects: normalizedProjects,
    certifications: certifications.map((entry) => ({
      name: readString(entry.name) || undefined,
      issuer: readString(entry.issuer) || undefined,
      issue_date: readString(entry.issue_date) || undefined,
      expiry_date: readString(entry.expiry_date) || undefined,
      credential_id: readString(entry.credential_id) || undefined,
      notes: pickFirstString(entry.notes_final, entry.notes_ai, entry.notes_raw, entry.notes) || undefined,
    })),
  }

  return {
    id: cvId,
    label: pickFirstString(record.version_name, target.target_role, personalInfo.full_name) || 'Saved Build CV',
    summary,
    cvText,
    structuredCv,
    rawDraft: record,
  }
}

function normalizeStructuredCvLists(value: Record<string, unknown>) {
  const normalized: Record<string, unknown> = { ...value }

  const workExperience = readRecordArray(value.work_experience || value.experience)
  if (workExperience.length > 0) {
    normalized.work_experience = workExperience.map((entry) => ({
      ...entry,
      bullets: pickFirstTextList(entry.bullets, entry.final_bullets, entry.ai_generated_bullets),
    }))
  }

  const projects = readRecordArray(value.projects)
  if (projects.length > 0) {
    normalized.projects = projects.map((entry) => {
      const descriptionText = pickFirstString(entry.description)
      const bullets = pickFirstTextList(entry.bullets, entry.description)

      return {
        ...entry,
        description: bullets.length <= 1 ? descriptionText || undefined : undefined,
        bullets,
      }
    })
  }

  return normalized
}

function extractTextFromResponse(value: unknown) {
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

function normalizeAnalysisResponse(value: unknown) {
  const record = readRecord(value) || {}
  const data = readRecord(record.data) || {}
  const root = Object.keys(data).length > 0 ? data : record
  const analysis = pickFirstRecord(root.analysis, root.phase1, root.job_fit_analysis) || {}

  return {
    jobDescription: pickFirstString(root.job_description, analysis.job_description),
    normalizedCv: pickFirstRecord(root.normalized_cv, root.parsed_cv, analysis.normalized_cv, analysis.parsed_cv),
    jobAnalysis: pickFirstRecord(root.job_analysis, analysis.job_analysis, analysis.requirements, root.requirements),
    matchReport: pickFirstRecord(root.match_report, analysis.match_report, root.report, analysis.report),
    suggestions: pickFirstRecordArray(root.section_suggestions, root.suggestions, analysis.section_suggestions, analysis.suggestions),
  }
}

function normalizeHistoryState(value: unknown): OptimizeHistoryState {
  const record = readRecord(value) || {}
  const data = readRecord(record.data) || {}
  const root = Object.keys(data).length > 0 ? data : record
  const normalizedAnalysis = normalizeAnalysisResponse(root)
  const editedRewrites = readRecord(root.edited_rewrites) || {}

  return {
    jobDescription: normalizedAnalysis.jobDescription,
    normalizedCv: normalizedAnalysis.normalizedCv,
    jobAnalysis: normalizedAnalysis.jobAnalysis,
    matchReport: normalizedAnalysis.matchReport,
    suggestions: normalizedAnalysis.suggestions,
    selectedSuggestionIds: pickFirstStringArray(root.selected_suggestion_ids, root.selectedSuggestions),
    rewrites: pickFirstRecordArray(root.rewrites, root.rewrite_candidates, root.rewrite_results),
    acceptedRewriteIds: pickFirstStringArray(root.accepted_rewrite_ids, root.acceptedRewriteIds),
    rejectedRewriteIds: pickFirstStringArray(root.rejected_rewrite_ids, root.rejectedRewriteIds),
    editedRewrites: Object.fromEntries(Object.entries(editedRewrites).map(([key, val]) => [key, readString(val)]).filter(([, val]) => Boolean(val))),
    finalStructuredCv:
      pickFirstRecord(root.final_structured_cv, root.optimized_cv, root.final_cv, root.applied_cv, root.optimized_structured_cv) || null,
    finalRenderText: pickFirstString(root.final_render_text, root.optimized_cv_text, root.final_cv_text, root.rendered_cv, root.preview_text),
    finalTemplateId: pickFirstString(root.final_template_id) || null,
    savedAt: pickFirstString(root.updated_at, root.saved_at, root.created_at),
    targetRole: pickFirstString(root.target_role, normalizedAnalysis.jobAnalysis?.target_role, normalizedAnalysis.jobAnalysis?.target_role_title),
  }
}

function normalizeRewriteResponse(value: unknown) {
  const record = readRecord(value) || {}
  const data = readRecord(record.data) || {}
  const root = Object.keys(data).length > 0 ? data : record

  return {
    rewrites: pickFirstRecordArray(root.rewrites, root.rewrite_candidates, root.rewrite_results),
    warnings: pickFirstStringArray(root.warnings),
  }
}

function normalizeApplyResponse(value: unknown) {
  const record = readRecord(value) || {}
  const data = readRecord(record.data) || {}
  const root = Object.keys(data).length > 0 ? data : record

  return {
    finalStructuredCv:
      pickFirstRecord(root.final_structured_cv, root.optimized_cv, root.final_cv, root.applied_cv, root.optimized_structured_cv) || null,
    finalRenderText: pickFirstString(root.final_render_text, root.optimized_cv_text, root.final_cv_text, root.rendered_cv, root.preview_text),
  }
}

function getSuggestionId(suggestion: Record<string, unknown>) {
  return pickFirstString(suggestion.suggestion_id, suggestion.id)
}

function getRewriteId(rewrite: Record<string, unknown>) {
  return pickFirstString(rewrite.rewrite_id, rewrite.id)
}

function getEditedRewriteValue(rewrite: Record<string, unknown>, editedRewrites: Record<string, string>) {
  const rewriteId = getRewriteId(rewrite)
  const editedValue = formatTextListValue(editedRewrites[rewriteId])

  if (editedValue) {
    return editedValue
  }

  return pickFirstTextList(
    rewrite.rewritten,
    rewrite.rewritten_text,
    rewrite.rewrite_text,
    rewrite.suggested_change,
    rewrite.suggested_text,
    rewrite.new_text,
    rewrite.new_content,
    rewrite.replacement,
    rewrite.replacement_text,
    rewrite.optimized_text,
    rewrite.optimized_content,
    rewrite.improved_text,
    rewrite.improved_version,
    rewrite.after,
    rewrite.proposed,
    rewrite.proposal,
    rewrite.content
  )
    .join('\n')
}

function collectAcceptedRewriteTexts(rewrites: Record<string, unknown>[], acceptedRewriteIds: string[], editedRewrites: Record<string, string>) {
  return rewrites
    .filter((rewrite) => acceptedRewriteIds.includes(getRewriteId(rewrite)))
    .map((rewrite) => getEditedRewriteValue(rewrite, editedRewrites))
    .filter(Boolean)
}

function normalizeRewriteForApply(rewrite: Record<string, unknown>, editedRewrites: Record<string, string>) {
  const rewriteId = getRewriteId(rewrite)
  const section = pickFirstString(rewrite.section)
  const rewritten = getEditedRewriteValue(rewrite, editedRewrites)
  const suggestionId = pickFirstString(rewrite.suggestion_id)
  const targetItemId = pickFirstString(rewrite.target_item_id)
  const targetBulletIndex = readNumber(rewrite.target_bullet_index)

  if (!rewriteId || !section || !rewritten) {
    return null
  }

  const payload: {
    rewrite_id: string
    suggestion_id?: string | null
    section: string
    target_item_id?: string | null
    target_bullet_index?: number | null
    rewritten: string
  } = {
    rewrite_id: rewriteId,
    section,
    rewritten,
  }

  if (suggestionId) {
    payload.suggestion_id = suggestionId
  }

  if (targetItemId) {
    payload.target_item_id = targetItemId
  }

  if (targetBulletIndex !== null) {
    payload.target_bullet_index = targetBulletIndex
  }

  return payload
}

function isGeneratedRewrite(rewrite: Record<string, unknown>) {
  return pickFirstString(rewrite.status) === 'success' && Boolean(getEditedRewriteValue(rewrite, {}).trim())
}

function isIncompleteRewrite(rewrite: Record<string, unknown>) {
  return !isGeneratedRewrite(rewrite)
}

function hasHistoryContent(historyState: OptimizeHistoryState | null) {
  if (!historyState) {
    return false
  }

  return Boolean(
    historyState.jobDescription ||
      historyState.normalizedCv ||
      historyState.jobAnalysis ||
      historyState.matchReport ||
      historyState.suggestions.length ||
      historyState.rewrites.length ||
      historyState.finalStructuredCv ||
      historyState.finalRenderText
  )
}

function renderValueList(value: unknown) {
  return readArray(value)
    .map((item) => {
      return readApiText(item)
    })
    .filter(Boolean)
}

function highlightText(text: string, acceptedTexts: string[]) {
  const normalized = text.trim().toLowerCase()

  if (!normalized) {
    return false
  }

  return acceptedTexts.some((candidate) => {
    const next = candidate.trim().toLowerCase()
    return next && (normalized.includes(next) || next.includes(normalized))
  })
}

function StructuredCvSection({
  title,
  items,
  acceptedTexts,
}: {
  title: string
  items: string[]
  acceptedTexts: string[]
}) {
  if (items.length === 0) {
    return null
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-serif text-xl font-semibold text-foreground">{title}</h3>
        <Badge variant="outline" className="shrink-0">{items.length}</Badge>
      </div>
      <div className="space-y-2">
        {items.map((item, index) => {
          const highlighted = highlightText(item, acceptedTexts)

          return (
            <div
              key={`${title}-${index}-${item}`}
              className={`rounded-xl border px-4 py-3 text-sm ${
                highlighted ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-border bg-background text-foreground'
              }`}
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <p className="min-w-0 whitespace-pre-wrap break-words">{item}</p>
                {highlighted ? <Badge className="shrink-0 bg-amber-500 text-white hover:bg-amber-500">Updated</Badge> : null}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function OptimizeCvWorkspace() {
  const { user, profile } = useUserAuth()
  const { isPremiumUser, openPremiumDialog, premiumEnabled, premiumSettings } = usePremium()
  const [loginOpen, setLoginOpen] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  const [previewHtml, setPreviewHtml] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [downloadingPreview, setDownloadingPreview] = useState(false)
  const [viewingPreview, setViewingPreview] = useState(false)
  const [availableTemplates, setAvailableTemplates] = useState<CvTemplateOption[]>(DEFAULT_CV_TEMPLATES)
  const [selectedFinalTemplateId, setSelectedFinalTemplateId] = useState(DEFAULT_CV_TEMPLATES[0].id)
  const [wallet, setWallet] = useState<WalletResponse | null>(null)
  const [savedBuildSource, setSavedBuildSource] = useState<SavedBuildCvSource | null>(null)
  const [buildSourceLoading, setBuildSourceLoading] = useState(false)
  const [historyState, setHistoryState] = useState<OptimizeHistoryState | null>(null)
  const [historyReady, setHistoryReady] = useState(false)
  const [sourceType, setSourceType] = useState<OptimizeSourceType>('upload')
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [jobDescription, setJobDescription] = useState('')
  const [settings, setSettings] = useState<OptimizeSettingsState>(DEFAULT_SETTINGS)
  const [analysisNormalizedCv, setAnalysisNormalizedCv] = useState<Record<string, unknown> | null>(null)
  const [jobAnalysis, setJobAnalysis] = useState<Record<string, unknown> | null>(null)
  const [matchReport, setMatchReport] = useState<Record<string, unknown> | null>(null)
  const [suggestions, setSuggestions] = useState<Record<string, unknown>[]>([])
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<string[]>([])
  const [rewriteCandidates, setRewriteCandidates] = useState<Record<string, unknown>[]>([])
  const [acceptedRewriteIds, setAcceptedRewriteIds] = useState<string[]>([])
  const [rejectedRewriteIds, setRejectedRewriteIds] = useState<string[]>([])
  const [editedRewrites, setEditedRewrites] = useState<Record<string, string>>({})
  const [finalStructuredCv, setFinalStructuredCv] = useState<Record<string, unknown> | null>(null)
  const [finalRenderText, setFinalRenderText] = useState('')
  const [analyzeLoading, setAnalyzeLoading] = useState(false)
  const [rewriteLoading, setRewriteLoading] = useState(false)
  const [applyLoading, setApplyLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [usageStatus, setUsageStatus] = useState<Awaited<ReturnType<typeof getToolUsageStatus>> | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const effectiveSettings = settings

  const unlockedTemplateIds = useMemo(() => readStringArray(wallet?.unlocked_templates), [wallet])
  const accessibleTemplates = useMemo(
    () => getAccessibleCvTemplates(availableTemplates, Boolean(profile?.isPremium), unlockedTemplateIds),
    [availableTemplates, profile?.isPremium, unlockedTemplateIds]
  )
  const selectableTemplates =
    accessibleTemplates.length > 0 ? accessibleTemplates : DEFAULT_CV_TEMPLATES
  const acceptedTexts = useMemo(
    () => collectAcceptedRewriteTexts(rewriteCandidates, acceptedRewriteIds, editedRewrites),
    [acceptedRewriteIds, editedRewrites, rewriteCandidates]
  )
  const generatedRewriteCandidates = useMemo(
    () => rewriteCandidates.filter(isGeneratedRewrite),
    [rewriteCandidates]
  )
  const incompleteRewriteCandidates = useMemo(
    () => rewriteCandidates.filter(isIncompleteRewrite),
    [rewriteCandidates]
  )
  const optimizedSourceAvailable = Boolean(rewriteCandidates.length || finalStructuredCv || finalRenderText || hasHistoryContent(historyState))
  const showOptimizedSourceCard = optimizedSourceAvailable
  const showBuildSourceCard = !buildSourceLoading && Boolean(savedBuildSource)
  const showOnlyUploadSource = !showOptimizedSourceCard && !showBuildSourceCard
  const premiumOnly = premiumEnabled && premiumSettings.premiumToolsOnly && premiumSettings.cvOptimizerPremiumOnly
  const limitEnabled = premiumOnly || premiumSettings.cvOptimizerDailyLimitEnabled
  const hasUnlimitedAccess = premiumEnabled && isPremiumUser

  useEffect(() => {
    let active = true

    const loadTemplates = async () => {
      try {
        const templateSnap = await getDoc(doc(db, 'site_config', 'cv_tools'))
        if (!active) {
          return
        }

        setAvailableTemplates(templateSnap.exists() ? normalizeCvToolConfig(templateSnap.data()).templates : DEFAULT_CV_TEMPLATES)
      } catch {
        if (active) {
          setAvailableTemplates(DEFAULT_CV_TEMPLATES)
        }
      }
    }

    void loadTemplates()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!user) {
      setWallet(null)
      return
    }

    let active = true

    const loadWallet = async () => {
      try {
        const nextWallet = await getWallet()

        if (active) {
          setWallet(nextWallet)
        }
      } catch {
        if (active) {
          setWallet(null)
        }
      }
    }

    void loadWallet()

    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    let active = true

    const syncUsageStatus = async () => {
      const nextStatus = await getToolUsageStatus({
        tool: 'cvOptimizer',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings,
      })

      if (active) {
        setUsageStatus(nextStatus)
      }
    }

    void syncUsageStatus()

    return () => {
      active = false
    }
  }, [isPremiumUser, premiumSettings, user?.uid])

  useEffect(() => {
    setSelectedFinalTemplateId((current) => normalizeCvTemplateId(current, selectableTemplates))
  }, [selectableTemplates])

  useEffect(() => {
    let active = true

    const loadSavedBuildSource = async () => {
      if (!user) {
        setSavedBuildSource(null)
        return
      }

      setBuildSourceLoading(true)

      try {
        const drafts = await listBuildCvs()
        const normalizedDraftIds = normalizeSavedDraftIds(drafts)
        const cachedDraftId = getLastBuildCvId(user.uid)
        const fallbackDraftIds = [normalizedDraftIds[0], cachedDraftId, user.uid].filter(
          (value, index, array): value is string => Boolean(value) && array.indexOf(value) === index
        )
        const latestDraftId = fallbackDraftIds[0]

        if (!latestDraftId) {
          if (active) {
            setSavedBuildSource(null)
          }
          return
        }

        let details: unknown = null
        let resolvedDraftId = latestDraftId

        for (const candidateId of fallbackDraftIds) {
          try {
            details = await getBuildCv(candidateId)
            resolvedDraftId = candidateId
            break
          } catch {
            continue
          }
        }

        if (active) {
          setSavedBuildSource(details ? normalizeSavedBuildCvSource(resolvedDraftId, details) : null)
        }
      } catch {
        if (active) {
          setSavedBuildSource(null)
        }
      } finally {
        if (active) {
          setBuildSourceLoading(false)
        }
      }
    }

    void loadSavedBuildSource()

    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    let active = true

    const loadHistory = async () => {
      if (!user) {
        setHistoryState(null)
        setHistoryReady(true)
        return
      }

      setHistoryReady(false)

      try {
        const history = await getOptimizeHistory()
        const normalized = normalizeHistoryState(history)

        if (!active) {
          return
        }

        if (hasHistoryContent(normalized)) {
          setHistoryState(normalized)
          setJobDescription(normalized.jobDescription)
          setAnalysisNormalizedCv(normalized.normalizedCv)
          setJobAnalysis(normalized.jobAnalysis)
          setMatchReport(normalized.matchReport)
          setSuggestions(normalized.suggestions)
          setSelectedSuggestionIds(normalized.selectedSuggestionIds)
          setRewriteCandidates(normalized.rewrites)
          setAcceptedRewriteIds(normalized.acceptedRewriteIds)
          setRejectedRewriteIds(normalized.rejectedRewriteIds)
          setEditedRewrites(normalized.editedRewrites)
          setFinalStructuredCv(normalized.finalStructuredCv)
          setFinalRenderText(normalized.finalRenderText)
            setSelectedFinalTemplateId(normalizeCvTemplateId(normalized.finalTemplateId, selectableTemplates))
          if (normalized.finalStructuredCv || normalized.finalRenderText) {
            setSourceType('optimized')
          } else if (savedBuildSource) {
            setSourceType('build')
          }
        } else {
          setHistoryState(null)
        }
      } catch {
        if (active) {
          setHistoryState(null)
        }
      } finally {
        if (active) {
          setHistoryReady(true)
        }
      }
    }

    void loadHistory()

    return () => {
      active = false
    }
  }, [savedBuildSource, selectableTemplates, user])

  useEffect(() => {
    if (!user || !historyReady) {
      return
    }

    const hasPersistableState = Boolean(
      selectedSuggestionIds.length ||
        rewriteCandidates.length ||
        acceptedRewriteIds.length ||
        rejectedRewriteIds.length ||
        Object.keys(editedRewrites).length ||
        finalStructuredCv ||
        finalRenderText
    )

    if (!hasPersistableState) {
      return
    }

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current)
    }

    saveTimerRef.current = window.setTimeout(() => {
      void saveOptimizeState({
        selected_suggestion_ids: selectedSuggestionIds,
        accepted_rewrite_ids: acceptedRewriteIds,
        rejected_rewrite_ids: rejectedRewriteIds,
        edited_rewrites: editedRewrites,
        final_template_id: selectedFinalTemplateId,
      }).catch(() => undefined)
    }, 500)

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current)
      }
    }
  }, [
    acceptedRewriteIds,
    editedRewrites,
    finalRenderText,
    finalStructuredCv,
    historyReady,
    rejectedRewriteIds,
    rewriteCandidates,
    selectedFinalTemplateId,
    selectedSuggestionIds,
    user,
  ])

  useEffect(() => {
    if (!previewMode || !(finalStructuredCv || finalRenderText)) {
      return
    }

    let active = true

    const loadPreview = async () => {
      setPreviewLoading(true)
      setPreviewError('')

      try {
        const html = await getFinalPreviewHtml(selectedFinalTemplateId)

        if (active) {
          setPreviewHtml(sanitizeArrayLiteralHtml(html))
        }
      } catch (previewLoadError) {
        if (active) {
          setPreviewHtml('')
          setPreviewError(getErrorMessage(previewLoadError))
        }
      } finally {
        if (active) {
          setPreviewLoading(false)
        }
      }
    }

    void loadPreview()

    return () => {
      active = false
    }
  }, [finalRenderText, finalStructuredCv, previewMode, selectedFinalTemplateId])

  useEffect(() => {
    if (sourceType === 'optimized' && !optimizedSourceAvailable) {
      setSourceType(savedBuildSource ? 'build' : 'upload')
      return
    }

    if (sourceType === 'build' && !savedBuildSource && !buildSourceLoading) {
      setSourceType('upload')
    }
  }, [buildSourceLoading, optimizedSourceAvailable, savedBuildSource, sourceType])

  const requireSignedIn = () => {
    if (user) {
      return true
    }

    setError('Please sign in to use Optimize CV.')
    setSuccess('')
    setLoginOpen(true)
    return false
  }

  const resolveAnalysisSource = async () => {
    let rawCvText = ''
    let structuredCv: Record<string, unknown> | null = null
    let targetRole = ''

    if (sourceType === 'upload') {
      if (!uploadedFile) {
        throw new Error('Upload a CV file before running analysis.')
      }

      const extracted = await extractCvText(uploadedFile)
      rawCvText = extractTextFromResponse(extracted)

      if (!rawCvText) {
        throw new Error('The backend did not return any CV text from the uploaded file.')
      }
    }

    if (sourceType === 'build') {
      if (!savedBuildSource) {
        throw new Error('No saved Build CV is available yet.')
      }

      structuredCv = savedBuildSource.structuredCv
      rawCvText = savedBuildSource.cvText
      targetRole = pickFirstString(readRecord(savedBuildSource.rawDraft.target)?.target_role)
    }

    if (sourceType === 'optimized') {
      structuredCv = finalStructuredCv || historyState?.finalStructuredCv || null
      rawCvText = finalRenderText || historyState?.finalRenderText || stringifyStructuredCv(structuredCv)

      if (!structuredCv && !rawCvText) {
        throw new Error('No saved optimized CV is available yet.')
      }
    }

    return { rawCvText, structuredCv, targetRole }
  }

  const applyAnalysisState = (normalized: ReturnType<typeof normalizeAnalysisResponse>) => {
    setAnalysisNormalizedCv(normalized.normalizedCv)
    setJobAnalysis(normalized.jobAnalysis)
    setMatchReport(normalized.matchReport)
    setSuggestions(normalized.suggestions)
    setSelectedSuggestionIds([])
    setRewriteCandidates([])
    setAcceptedRewriteIds([])
    setRejectedRewriteIds([])
    setEditedRewrites({})
    setFinalStructuredCv(null)
    setFinalRenderText('')
    setHistoryState((current) => ({
      jobDescription: normalized.jobDescription || jobDescription.trim(),
      normalizedCv: normalized.normalizedCv,
      jobAnalysis: normalized.jobAnalysis,
      matchReport: normalized.matchReport,
      suggestions: normalized.suggestions,
      selectedSuggestionIds: [],
      rewrites: [],
      acceptedRewriteIds: [],
      rejectedRewriteIds: [],
      editedRewrites: {},
      finalStructuredCv: null,
      finalRenderText: '',
      finalTemplateId: current?.finalTemplateId || null,
      savedAt: current?.savedAt || '',
      targetRole: pickFirstString(normalized.jobAnalysis?.target_role, normalized.jobAnalysis?.target_role_title),
    }))
  }

  const applyRewriteState = (
    normalizedRewrites: ReturnType<typeof normalizeRewriteResponse>,
    nextSelectedSuggestionIds: string[]
  ) => {
    setRewriteCandidates(normalizedRewrites.rewrites)
    setAcceptedRewriteIds([])
    setRejectedRewriteIds([])
    setEditedRewrites({})
    setFinalStructuredCv(null)
    setFinalRenderText('')
    setHistoryState((current) =>
      current
        ? {
            ...current,
            selectedSuggestionIds: nextSelectedSuggestionIds,
            rewrites: normalizedRewrites.rewrites,
            acceptedRewriteIds: [],
            rejectedRewriteIds: [],
            editedRewrites: {},
            finalStructuredCv: null,
            finalRenderText: '',
          }
        : current
    )
  }

  const handleAnalyze = async () => {
    if (!requireSignedIn()) {
      return
    }

    if (!jobDescription.trim()) {
      setError('Paste the job description before running analysis.')
      setSuccess('')
      return
    }

    setAnalyzeLoading(true)
    setError('')
    setSuccess('')

    try {
      const usageResult = await checkToolUsageAllowance({
        tool: 'cvOptimizer',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings,
      })

      setUsageStatus(usageResult.status)

      if (!usageResult.allowed) {
        const limitMessage =
          usageResult.status.premiumRequired
            ? 'CV Optimizer requires a Pro subscription.'
            : usageResult.status.limit === null
            ? 'Daily usage is currently unavailable.'
            : premiumEnabled
              ? `You have reached your ${usageResult.status.limit} free CV Optimizer runs for today. Upgrade to Pro for unlimited access.`
              : `You have used all ${usageResult.status.limit} free CV Optimizer runs for today. Please come back tomorrow.`

        setError(limitMessage)
        setSuccess('')

        if (premiumEnabled) {
          openPremiumDialog()
        }

        return
      }

      const { rawCvText, structuredCv, targetRole } = await resolveAnalysisSource()

      const response = await analyzeJobFit({
        raw_cv_text: rawCvText || undefined,
        structured_cv: structuredCv || undefined,
        job_description: jobDescription.trim(),
        target_role: targetRole || undefined,
        options: {
          strict_mode: effectiveSettings.strictGrounding,
          include_suggestions: effectiveSettings.showSuggestions,
          include_scores: true,
          include_keyword_gaps: true,
        },
      })

      const normalized = normalizeAnalysisResponse(response)

      if (!normalized.normalizedCv && !normalized.jobAnalysis && !normalized.matchReport) {
        throw new Error('The backend did not return analysis data.')
      }

      try {
        const nextUsageStatus = await recordSuccessfulToolUsage({
          tool: 'cvOptimizer',
          userId: user?.uid,
          isPremiumUser,
          premiumSettings,
          status: usageResult.status,
        })
        setUsageStatus(nextUsageStatus)
      } catch (usageError) {
        console.error('Unable to record successful CV Optimizer usage:', usageError)
      }

      applyAnalysisState(normalized)
      setSuccess('Phase 1 analysis is ready.')
    } catch (analyzeError) {
        setError(
          normalizeWebToolErrorMessage(
            analyzeError,
            'CV Optimizer is temporarily unavailable right now. Please try again shortly.'
          )
        )
    } finally {
      setAnalyzeLoading(false)
    }
  }

  const handleGenerateRewrite = async () => {
    if (!requireSignedIn()) {
      return
    }

    if (!analysisNormalizedCv || !jobAnalysis || !matchReport) {
      setError('Run analysis first before generating rewrites.')
      setSuccess('')
      return
    }

    if (effectiveSettings.showSuggestions && selectedSuggestionIds.length === 0) {
      setError('Select at least one suggestion before generating a rewrite.')
      setSuccess('')
      return
    }

    setRewriteLoading(true)
    setError('')
    setSuccess('')

    try {
      const response = await rewriteSections({
        normalized_cv: analysisNormalizedCv,
        job_analysis: jobAnalysis,
        match_report: matchReport,
        section_suggestions: suggestions,
        selected_suggestion_ids: selectedSuggestionIds,
        selected_targets: suggestions
          .filter((suggestion) => selectedSuggestionIds.includes(getSuggestionId(suggestion)))
          .map((suggestion) => ({
            section: pickFirstString(suggestion.section),
            target_item_id: pickFirstString(suggestion.target_item_id) || null,
            target_bullet_index: readNumber(suggestion.target_bullet_index),
            suggestion_id: getSuggestionId(suggestion) || null,
          })),
        options: {
          tone: effectiveSettings.rewriteTone,
          style: effectiveSettings.rewriteStyle,
          spelling: 'uk',
          max_length: 'medium',
          preserve_brevity: true,
          strict_grounding: effectiveSettings.strictGrounding,
        },
      })

      const normalized = normalizeRewriteResponse(response)

      if (normalized.rewrites.length === 0) {
        throw new Error('The backend did not return rewrite candidates.')
      }

      applyRewriteState(normalized, selectedSuggestionIds)
      const generatedCount = normalized.rewrites.filter(isGeneratedRewrite).length
      const incompleteCount = normalized.rewrites.length - generatedCount
      setSuccess(
        generatedCount > 0
          ? incompleteCount > 0
            ? `${generatedCount} generated rewrite${generatedCount === 1 ? '' : 's'} ready. ${incompleteCount} candidate${incompleteCount === 1 ? '' : 's'} need more evidence or user input.`
            : 'Rewrite candidates are ready.'
          : 'The API did not generate rewrite text for the selected suggestions. Try suggestions with existing CV evidence or turn off Strict grounding.'
      )
    } catch (rewriteError) {
        setError(
          normalizeWebToolErrorMessage(
            rewriteError,
            'Rewrite generation is temporarily unavailable right now. Please try again shortly.'
          )
        )
    } finally {
      setRewriteLoading(false)
    }
  }

  const handleApplyRewrites = async () => {
    if (!requireSignedIn()) {
      return
    }

    if (!analysisNormalizedCv || rewriteCandidates.length === 0) {
      setError('Generate rewrite candidates before applying them.')
      setSuccess('')
      return
    }

    if (acceptedRewriteIds.length === 0) {
      setError('Accept at least one rewrite before applying changes.')
      setSuccess('')
      return
    }

    setApplyLoading(true)
    setError('')
    setSuccess('')

    try {
      const acceptedPayload = buildAcceptedRewritePayload()

      if (!acceptedPayload) {
        setError('One or more accepted rewrites are missing rewrite text or section data. Add rewrite text or unaccept the empty candidates before applying changes.')
        setSuccess('')
        return
      }

      const response = await applyRewrites({
        normalized_cv: normalizeStructuredCvLists(analysisNormalizedCv),
        accepted_rewrites: acceptedPayload,
        merge_strategy: 'replace',
      })

      const normalized = normalizeApplyResponse(response)
      const nextFinalStructuredCv = normalized.finalStructuredCv
        ? normalizeStructuredCvLists(normalized.finalStructuredCv)
        : null

      if (!nextFinalStructuredCv && !normalized.finalRenderText) {
        throw new Error('The backend did not return an optimized CV preview.')
      }

      setFinalStructuredCv(nextFinalStructuredCv)
      setFinalRenderText(normalized.finalRenderText)
      setHistoryState((current) =>
        current
          ? {
              ...current,
              rewrites: rewriteCandidates,
              acceptedRewriteIds,
              rejectedRewriteIds,
              editedRewrites,
              finalStructuredCv: nextFinalStructuredCv,
              finalRenderText: normalized.finalRenderText,
              finalTemplateId: selectedFinalTemplateId,
            }
          : current
      )
      setSuccess('Accepted rewrites have been applied.')
    } catch (applyError) {
        setError(
          normalizeWebToolErrorMessage(
            applyError,
            'Applying rewrites is temporarily unavailable right now. Please try again shortly.'
          )
        )
    } finally {
      setApplyLoading(false)
    }
  }

  const buildAcceptedRewritePayload = () => {
    const acceptedCandidates = rewriteCandidates
      .filter((rewrite) => acceptedRewriteIds.includes(getRewriteId(rewrite)))
    const acceptedRewrites = acceptedCandidates
      .map((rewrite) => normalizeRewriteForApply(rewrite, editedRewrites))
      .filter((rewrite): rewrite is NonNullable<typeof rewrite> => Boolean(rewrite))

    return acceptedRewrites.length === acceptedCandidates.length ? acceptedRewrites : null
  }

  const handleDownloadPreview = async () => {
    setPreviewError('')
    setDownloadingPreview(true)

    try {
      if (analysisNormalizedCv && acceptedRewriteIds.length > 0 && rewriteCandidates.length > 0) {
        const acceptedPayload = buildAcceptedRewritePayload()

        if (!acceptedPayload) {
          throw new Error('One or more accepted rewrites are missing rewrite text or section data. Add rewrite text or unaccept the empty candidates before downloading.')
        }

        const response = await applyRewrites({
          normalized_cv: normalizeStructuredCvLists(analysisNormalizedCv),
          accepted_rewrites: acceptedPayload,
          merge_strategy: 'replace',
        })
        const normalized = normalizeApplyResponse(response)

        if (normalized.finalStructuredCv) {
          setFinalStructuredCv(normalizeStructuredCvLists(normalized.finalStructuredCv))
        }

        if (normalized.finalRenderText) {
          setFinalRenderText(normalized.finalRenderText)
        }
      }

      const result = await downloadFinalOptimizedCvPdf(selectedFinalTemplateId)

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
    } catch (downloadError) {
      setPreviewError(getErrorMessage(downloadError))
    } finally {
      setDownloadingPreview(false)
    }
  }

  const handleViewPreview = async () => {
    setPreviewError('')
    setViewingPreview(true)

    let target: ReturnType<typeof openPdfEditHubWindow> | null = null

    try {
      target = openPdfEditHubWindow('optimized-cv.pdf')

      if (analysisNormalizedCv && acceptedRewriteIds.length > 0 && rewriteCandidates.length > 0) {
        const acceptedPayload = buildAcceptedRewritePayload()

        if (!acceptedPayload) {
          throw new Error('One or more accepted rewrites are missing rewrite text or section data. Add rewrite text or unaccept the empty candidates before viewing.')
        }

        const response = await applyRewrites({
          normalized_cv: normalizeStructuredCvLists(analysisNormalizedCv),
          accepted_rewrites: acceptedPayload,
          merge_strategy: 'replace',
        })
        const normalized = normalizeApplyResponse(response)

        if (normalized.finalStructuredCv) {
          setFinalStructuredCv(normalizeStructuredCvLists(normalized.finalStructuredCv))
        }

        if (normalized.finalRenderText) {
          setFinalRenderText(normalized.finalRenderText)
        }
      }

      const result = await downloadFinalOptimizedCvPdf(selectedFinalTemplateId)
      await sendPdfToPdfEditHub(target, result)
    } catch (viewError) {
      setPreviewError(getErrorMessage(viewError))
      target?.popup.close()
    } finally {
      setViewingPreview(false)
    }
  }

  const hasSelectedCvSource =
    sourceType === 'upload'
      ? Boolean(uploadedFile)
      : sourceType === 'build'
        ? Boolean(savedBuildSource)
        : optimizedSourceAvailable
  const hasJobDescription = Boolean(jobDescription.trim())
  const hasAnalysis = Boolean(jobAnalysis || matchReport || analysisNormalizedCv)
  const hasRewrites = rewriteCandidates.length > 0
  const hasOptimizedResult = Boolean(finalStructuredCv || finalRenderText)
  const activeProgressStep: OptimizerProgressStep['id'] = previewMode
    ? 'preview'
    : !hasSelectedCvSource
      ? 'source'
      : !hasJobDescription
        ? 'job'
        : !hasAnalysis
          ? 'analysis'
          : !hasRewrites
            ? 'rewrites'
            : !hasOptimizedResult
              ? 'rewrites'
              : 'preview'
  const progressSteps: OptimizerProgressStep[] = [
    {
      id: 'source',
      label: 'CV Source',
      description: 'Choose upload, saved CV, or optimized CV.',
      completed: hasSelectedCvSource,
      active: activeProgressStep === 'source',
      enabled: true,
    },
    {
      id: 'job',
      label: 'Job Description',
      description: 'Paste the target role details.',
      completed: hasJobDescription,
      active: activeProgressStep === 'job',
      enabled: hasSelectedCvSource,
    },
    {
      id: 'analysis',
      label: 'Analysis',
      description: 'Review fit, gaps, and parsed CV data.',
      completed: hasAnalysis,
      active: activeProgressStep === 'analysis',
      enabled: hasSelectedCvSource && hasJobDescription,
    },
    {
      id: 'rewrites',
      label: 'Rewrites',
      description: 'Generate and accept improved sections.',
      completed: hasOptimizedResult,
      active: activeProgressStep === 'rewrites',
      enabled: hasAnalysis,
    },
    {
      id: 'preview',
      label: 'Preview & Download',
      description: 'Check the final CV and export PDF.',
      completed: previewMode && hasOptimizedResult,
      active: activeProgressStep === 'preview',
      enabled: hasOptimizedResult,
    },
  ]

  const goToProgressStep = (step: OptimizerProgressStep) => {
    if (!step.enabled) {
      return
    }

    if (step.id === 'preview') {
      setPreviewMode(true)
      return
    }

    setPreviewMode(false)
    window.setTimeout(() => {
      document.getElementById(`optimizer-step-${step.id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    }, 0)
  }

  const progressTracker = (
    <Card className="border-border/70 bg-background p-4 sm:p-5">
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-start gap-3">
          {progressSteps.map((step, index) => (
            <div key={step.id} className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => goToProgressStep(step)}
                disabled={!step.enabled}
                aria-current={step.active ? 'step' : undefined}
                className={`group flex w-44 flex-col rounded-lg border p-3 text-left transition sm:w-48 ${
                  step.active
                    ? 'border-primary bg-primary/5 shadow-sm'
                    : step.completed
                      ? 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-300'
                      : step.enabled
                        ? 'border-border bg-background hover:bg-muted/40'
                        : 'border-border bg-muted/30 opacity-55'
                }`}
              >
                <span
                  className={`mb-2 flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${
                    step.completed
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : step.active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-muted-foreground'
                  }`}
                >
                  {step.completed ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span className="text-sm font-semibold text-foreground">{step.label}</span>
                <span className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.description}</span>
              </button>
              {index < progressSteps.length - 1 ? (
                <div
                  className={`mt-6 h-px w-8 shrink-0 ${
                    step.completed ? 'bg-emerald-300' : 'bg-border'
                  }`}
                  aria-hidden="true"
                />
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </Card>
  )

  if (previewMode) {
    return (
      <div className="space-y-6">
        <Card id="optimizer-step-preview" className="scroll-mt-24 border-border/70 bg-background p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <Button type="button" variant="ghost" className="h-auto px-0 text-sm" onClick={() => setPreviewMode(false)}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Optimize CV
              </Button>
              <div>
                <h2 className="font-serif text-3xl font-bold text-foreground">Preview Optimized CV</h2>
                <p className="text-sm text-muted-foreground">Switch templates here and export the optimized CV once it looks right.</p>
              </div>
            </div>
            <div className="flex flex-col gap-3 lg:items-end">
              <div className="flex flex-wrap items-center gap-2">
                {selectableTemplates.map((template) => (
                  <Button
                    key={template.id}
                    type="button"
                    size="sm"
                    variant={selectedFinalTemplateId === template.id ? 'default' : 'outline'}
                    onClick={() => setSelectedFinalTemplateId(template.id)}
                  >
                    {template.label}
                  </Button>
                ))}
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  className="w-full justify-center gap-2 sm:w-auto"
                  onClick={handleViewPreview}
                  disabled={viewingPreview || downloadingPreview}
                >
                  {viewingPreview ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                  View CV
                </Button>
                <Button
                  type="button"
                  size="lg"
                  className="w-full justify-center gap-2 sm:w-auto"
                  onClick={handleDownloadPreview}
                  disabled={downloadingPreview || viewingPreview}
                >
                  {downloadingPreview ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Download PDF
                </Button>
              </div>
            </div>
          </div>
        </Card>

        {progressTracker}

        {previewError ? <p className="text-sm text-destructive">{previewError}</p> : null}

        <Card className="overflow-hidden border-border/70 bg-background">
          {previewLoading ? (
            <div className="flex min-h-[42rem] items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : previewHtml ? (
            <iframe title="Optimized CV preview" srcDoc={previewHtml} className="min-h-[42rem] w-full bg-white" />
          ) : (
            <div className="px-6 py-16 text-center text-sm text-muted-foreground">No preview is available yet.</div>
          )}
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Card className="border-border/70 bg-background p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">
              <Sparkles className="h-3.5 w-3.5" />
              Optimize CV
            </div>
            <div>
              <h2 className="font-serif text-3xl font-bold text-foreground">Optimize CV</h2>
              <p className="text-sm text-muted-foreground">
                Choose a CV source, analyze the job fit, generate rewrites, and preview the optimized result.
              </p>
            </div>
          </div>
        </div>
      </Card>

      {progressTracker}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {success ? <p className="text-sm text-emerald-700">{success}</p> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card id="optimizer-step-source" className="scroll-mt-24 border-border/70 bg-background p-5 sm:p-6">
            <div className="space-y-5">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-foreground">CV source</h3>
                <p className="mt-1 text-sm text-muted-foreground">Pick exactly which CV source you want to optimize.</p>
              </div>
                {limitEnabled && user && usageStatus?.limited && !hasUnlimitedAccess ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    {usageStatus.premiumRequired
                      ? 'CV Optimizer requires a Pro subscription.'
                      : usageStatus.reached
                      ? `You have used all ${usageStatus.limit} free CV Optimizer runs for today.`
                      : `${usageStatus.remaining} of ${usageStatus.limit} free CV Optimizer runs left today.`}
                  </div>
                ) : limitEnabled && !user ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                  {premiumOnly
                    ? 'Sign in to use CV Optimizer with a Pro subscription.'
                    : `Sign in to use CV Optimizer. Free accounts can run it up to ${premiumSettings.freeDailyToolLimit} times per day.`}
                </div>
              ) : hasUnlimitedAccess ? (
                <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                  Pro members have unlimited CV Optimizer runs.
                </div>
              ) : null}
              <div className={`grid gap-4 ${showOnlyUploadSource ? 'md:grid-cols-1' : 'md:grid-cols-2 xl:grid-cols-3'}`}>
                {showOptimizedSourceCard ? (
                  <button
                    type="button"
                    onClick={() => setSourceType('optimized')}
                    className={`rounded-2xl border p-5 text-left transition ${
                      sourceType === 'optimized' ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-muted/40'
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <FileStack className="h-5 w-5 text-primary" />
                      {sourceType === 'optimized' ? <Badge>Selected</Badge> : null}
                    </div>
                    <p className="font-semibold text-foreground">Saved optimized CV</p>
                    <p className="mt-2 text-sm text-muted-foreground">Use the current optimize session output, including rewrites or the final optimized CV.</p>
                  </button>
                ) : null}

                {showBuildSourceCard ? (
                  <button
                    type="button"
                    onClick={() => setSourceType('build')}
                    className={`rounded-2xl border p-5 text-left transition ${
                      sourceType === 'build' ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-muted/40'
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <Sparkles className="h-5 w-5 text-primary" />
                      {sourceType === 'build' ? <Badge>Selected</Badge> : null}
                    </div>
                    <p className="font-semibold text-foreground">Saved Build CV</p>
                    <p className="mt-2 text-sm text-muted-foreground">{savedBuildSource?.label}</p>
                  </button>
                ) : null}

                <div className={`rounded-2xl border p-5 transition ${sourceType === 'upload' ? 'border-primary bg-primary/5' : 'border-border bg-background'}`}>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <Upload className="h-5 w-5 text-primary" />
                    {sourceType === 'upload' ? <Badge>Selected</Badge> : null}
                  </div>
                  <p className="font-semibold text-foreground">Upload CV for one-off analysis</p>
                  <p className="mt-2 text-sm text-muted-foreground">Upload a PDF or DOCX and optimize it without changing your saved drafts.</p>
                  <input
                    id="optimize-cv-upload"
                    type="file"
                    accept=".pdf,.doc,.docx"
                    className="hidden"
                    onChange={(event) => {
                      const nextFile = event.target.files?.[0] || null
                      setUploadedFile(nextFile)
                      setSourceType('upload')
                    }}
                  />
                  <label htmlFor="optimize-cv-upload" className="mt-4 inline-flex w-full">
                    <Button type="button" variant="outline" className="w-full" onClick={() => setSourceType('upload')} asChild>
                      <span>{uploadedFile ? uploadedFile.name : 'Choose file'}</span>
                    </Button>
                  </label>
                </div>
              </div>
              {buildSourceLoading ? <p className="text-sm text-muted-foreground">Loading your latest Build CV...</p> : null}
              {showOnlyUploadSource && !buildSourceLoading ? (
                <p className="text-sm text-muted-foreground">Saved sources will appear here once you have a Build CV draft or an Optimize CV session to reuse.</p>
              ) : null}
            </div>
          </Card>

          <Card id="optimizer-step-job" className="scroll-mt-24 border-border/70 bg-background p-5 sm:p-6">
            <div className="space-y-4">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-foreground">Job description</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Paste the target role description. Analysis will not run without it.
                </p>
              </div>
              <Textarea value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste the full job description here" className="min-h-52" />
              <Button
                type="button"
                size="lg"
                onClick={handleAnalyze}
                disabled={analyzeLoading || rewriteLoading || applyLoading}
              >
                {analyzeLoading || rewriteLoading || applyLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCcw className="mr-2 h-4 w-4" />
                )}
                Run analysis
              </Button>
            </div>
          </Card>

          {jobAnalysis ? (
            <Card id="optimizer-step-analysis" className="scroll-mt-24 border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-2xl font-semibold text-foreground">Job requirements</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {pickFirstString(jobAnalysis.job_summary, jobAnalysis.summary, jobAnalysis.overview, jobAnalysis.brief) || 'The backend extracted the target role requirements below.'}
                    </p>
                  </div>
                  <Badge variant="outline">Phase 1</Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ['Target role', pickFirstString(jobAnalysis.target_role, jobAnalysis.target_role_title, jobAnalysis.role)],
                    ['Seniority', pickFirstString(jobAnalysis.seniority, jobAnalysis.seniority_level, jobAnalysis.level)],
                    ['Employment', pickFirstString(jobAnalysis.employment_type, jobAnalysis.employment)],
                    ['Industry', pickFirstString(jobAnalysis.industry, jobAnalysis.industry_domain, jobAnalysis.target_industry)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-border bg-muted/20 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                      <p className="mt-2 break-words text-sm font-medium text-foreground">
                        {formatReadableLabel(value) || 'Not detected'}
                      </p>
                    </div>
                  ))}
                </div>

                <StructuredCvSection title="Responsibilities" items={renderValueList(jobAnalysis.key_responsibilities || jobAnalysis.responsibilities)} acceptedTexts={[]} />

                <div className="grid gap-4 lg:grid-cols-2">
                  <StructuredCvSection title="Matched requirements" items={renderValueList(matchReport?.matched_requirements || jobAnalysis.matched_requirements)} acceptedTexts={[]} />
                  <StructuredCvSection title="Missing requirements" items={renderValueList(matchReport?.missing_requirements || jobAnalysis.missing_requirements)} acceptedTexts={[]} />
                </div>
              </div>
            </Card>
          ) : null}

          {effectiveSettings.showParsedCv && analysisNormalizedCv ? (
            <Card className="border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-2xl font-semibold text-foreground">Parsed CV</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Review the normalized CV data the backend extracted before generating rewrites.</p>
                  </div>
                  {pickFirstString(analysisNormalizedCv.parser_source) ? (
                    <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left">
                      {formatReadableLabel(analysisNormalizedCv.parser_source)}
                    </Badge>
                  ) : null}
                </div>
                <StructuredCvSection title="Professional summary" items={[pickFirstString(analysisNormalizedCv.professional_summary, analysisNormalizedCv.summary)].filter(Boolean)} acceptedTexts={acceptedTexts} />
                <StructuredCvSection title="Skills" items={Object.entries(readRecord(analysisNormalizedCv.skills) || {}).flatMap(([key, val]) => readStringArray(val).length > 0 ? [`${toTitleCase(key)}: ${readStringArray(val).join(', ')}`] : [])} acceptedTexts={acceptedTexts} />
                <StructuredCvSection title="Work experience" items={readRecordArray(analysisNormalizedCv.work_experience).map((entry) => [[pickFirstString(entry.job_title, entry.role), pickFirstString(entry.company)].filter(Boolean).join(' - '), ...readStringArray(entry.bullets)].filter(Boolean).join('\n'))} acceptedTexts={acceptedTexts} />
                <StructuredCvSection title="Education" items={readRecordArray(analysisNormalizedCv.education).map((entry) => [[pickFirstString(entry.degree), pickFirstString(entry.field_of_study, entry.field), pickFirstString(entry.institution)].filter(Boolean).join(' - '), pickFirstString(entry.details, entry.grade)].filter(Boolean).join('\n'))} acceptedTexts={acceptedTexts} />
              </div>
            </Card>
          ) : null}

          {effectiveSettings.showMatchDetails && matchReport ? (
            <Card className="border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">Match report</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Use these scores and gaps to decide which rewrite suggestions to generate.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    ['Overall score', readNumber(matchReport.overall_match_score)],
                    ['ATS estimate', readNumber(matchReport.ATS_score_estimate)],
                    ['Keyword match', readNumber(matchReport.keyword_match_score)],
                    ['Content strength', readNumber(matchReport.content_strength_score)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-border bg-muted/20 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                      <p className="mt-2 font-serif text-3xl font-bold text-foreground">{value ?? 0}</p>
                    </div>
                  ))}
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <StructuredCvSection title="High-priority fixes" items={readStringArray(matchReport.high_priority_fixes)} acceptedTexts={[]} />
                  <StructuredCvSection title="Quick wins" items={readStringArray(matchReport.quick_wins)} acceptedTexts={[]} />
                </div>
              </div>
            </Card>
          ) : null}

          {effectiveSettings.showSuggestions && suggestions.length > 0 ? (
            <Card className="border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-serif text-2xl font-semibold text-foreground">Suggestions</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Select the suggestions you want to turn into rewrite candidates.</p>
                  </div>
                  <Badge variant="outline">{selectedSuggestionIds.length} selected</Badge>
                </div>
                <div className="space-y-3">
                  {suggestions.map((suggestion) => {
                    const suggestionId = getSuggestionId(suggestion)
                    const selected = selectedSuggestionIds.includes(suggestionId)
                    return (
                      <button
                        key={suggestionId || pickFirstString(suggestion.title, suggestion.reason)}
                        type="button"
                        onClick={() => setSelectedSuggestionIds((current) => selected ? current.filter((item) => item !== suggestionId) : [...current, suggestionId])}
                        className={`w-full rounded-2xl border p-4 text-left transition ${selected ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-muted/40'}`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 space-y-2">
                            <p className="break-words font-medium text-foreground">{pickFirstString(suggestion.title, suggestion.suggested_change) || 'Suggestion'}</p>
                            {pickFirstString(suggestion.reason) ? <p className="break-words text-sm text-muted-foreground">{pickFirstString(suggestion.reason)}</p> : null}
                          </div>
                          <Checkbox checked={selected} />
                        </div>
                      </button>
                    )
                  })}
                </div>
                {effectiveSettings.rewriteFlow ? (
                  <div className="flex justify-end">
                    <Button type="button" onClick={handleGenerateRewrite} disabled={rewriteLoading}>
                      {rewriteLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wand2 className="mr-2 h-4 w-4" />}
                      Generate Rewrite
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}

          {effectiveSettings.rewriteFlow && rewriteCandidates.length > 0 ? (
            <Card id="optimizer-step-rewrites" className="scroll-mt-24 border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-serif text-2xl font-semibold text-foreground">Rewrite candidates</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Accept generated rewrites, edit the text inline, then apply them to the final CV.</p>
                  </div>
                  <Badge variant="outline">{acceptedRewriteIds.length} accepted</Badge>
                </div>
                {incompleteRewriteCandidates.length > 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                    {incompleteRewriteCandidates.length} candidate{incompleteRewriteCandidates.length === 1 ? '' : 's'} did not include generated rewrite text. The API marked them as unsupported or needing more user input, so they are not available to apply.
                  </div>
                ) : null}
                {generatedRewriteCandidates.length > 0 ? (
                  <div className="space-y-4">
                    {generatedRewriteCandidates.map((rewrite) => {
                    const rewriteId = getRewriteId(rewrite)
                    const accepted = acceptedRewriteIds.includes(rewriteId)
                    const rewrittenValue = getEditedRewriteValue(rewrite, editedRewrites)
                    const originalValue = formatTextListValue(rewrite.original)
                    const canAcceptRewrite = Boolean(rewriteId && pickFirstString(rewrite.section) && rewrittenValue.trim())

                    return (
                      <div key={rewriteId || rewrittenValue} className="rounded-2xl border border-border bg-background p-5">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="space-y-3">
                            <div className="flex min-w-0 flex-wrap gap-2">
                              {pickFirstString(rewrite.status) ? (
                                <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left">
                                  {formatReadableLabel(rewrite.status)}
                                </Badge>
                              ) : null}
                              {pickFirstString(rewrite.confidence) ? (
                                <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left">
                                  {formatReadableLabel(rewrite.confidence)} confidence
                                </Badge>
                              ) : null}
                            </div>
                            {originalValue ? <div className="whitespace-pre-wrap break-words rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">{originalValue}</div> : null}
                          </div>
                          <Button
                            type="button"
                            variant={accepted ? 'default' : 'outline'}
                            disabled={!accepted && !canAcceptRewrite}
                            title={canAcceptRewrite || accepted ? undefined : 'This rewrite needs text before it can be accepted.'}
                            onClick={() => setAcceptedRewriteIds((current) => accepted ? current.filter((item) => item !== rewriteId) : [...current, rewriteId])}
                          >
                            {accepted ? <Check className="mr-2 h-4 w-4" /> : null}
                            {accepted ? 'Accepted' : canAcceptRewrite ? 'Accept' : 'Needs text'}
                          </Button>
                        </div>
                        <div className="mt-4 space-y-3">
                          <Textarea value={rewrittenValue} onChange={(event) => setEditedRewrites((current) => ({ ...current, [rewriteId]: event.target.value }))} className="min-h-28" />
                          {pickFirstString(rewrite.explanation) ? <p className="break-words text-sm text-muted-foreground">{pickFirstString(rewrite.explanation)}</p> : null}
                        </div>
                      </div>
                    )
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                    No generated rewrite text was returned for the selected suggestions.
                  </div>
                )}
                {generatedRewriteCandidates.length > 0 ? (
                  <div className="flex justify-end">
                    <Button type="button" onClick={handleApplyRewrites} disabled={applyLoading || acceptedRewriteIds.length === 0}>
                      {applyLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                      Apply Accepted Rewrites
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}

          {(finalStructuredCv || finalRenderText) ? (
            <Card id="optimizer-step-preview" className="scroll-mt-24 border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-serif text-2xl font-semibold text-foreground">Final optimized CV</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Review the optimized CV below. Rewritten content is highlighted.</p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => setPreviewMode(true)}>
                    <Eye className="mr-2 h-4 w-4" />
                    Preview Optimized CV
                  </Button>
                </div>
                {finalRenderText ? <div className="whitespace-pre-wrap break-words rounded-2xl border border-border bg-muted/20 px-4 py-4 text-sm text-foreground">{finalRenderText}</div> : null}
                {finalStructuredCv ? (
                  <div className="space-y-5">
                    <StructuredCvSection title="Optimized summary" items={[pickFirstString(finalStructuredCv.professional_summary, finalStructuredCv.summary)].filter(Boolean)} acceptedTexts={acceptedTexts} />
                    <StructuredCvSection title="Optimized experience" items={readRecordArray(finalStructuredCv.work_experience || finalStructuredCv.experience).map((entry) => [[pickFirstString(entry.job_title, entry.role), pickFirstString(entry.company)].filter(Boolean).join(' - '), ...readStringArray(entry.bullets)].filter(Boolean).join('\n'))} acceptedTexts={acceptedTexts} />
                    <StructuredCvSection title="Optimized education" items={readRecordArray(finalStructuredCv.education).map((entry) => [[pickFirstString(entry.degree), pickFirstString(entry.field, entry.field_of_study), pickFirstString(entry.institution)].filter(Boolean).join(' - '), pickFirstString(entry.details, entry.grade)].filter(Boolean).join('\n'))} acceptedTexts={acceptedTexts} />
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <Card className="border-border/70 bg-background p-5">
            <div className="space-y-5">
              <div>
                <h3 className="font-serif text-xl font-semibold text-foreground">Optimizer settings</h3>
                <p className="mt-1 text-sm text-muted-foreground">Adjust what analysis shows and how rewrites are generated.</p>
              </div>
              <div className="space-y-4">
                {([
                  ['Suggestions', settings.showSuggestions, (value: boolean) => setSettings((current) => ({ ...current, showSuggestions: value }))],
                  ['Rewrite flow', settings.rewriteFlow, (value: boolean) => setSettings((current) => ({ ...current, rewriteFlow: value }))],
                  ['Strict grounding', settings.strictGrounding, (value: boolean) => setSettings((current) => ({ ...current, strictGrounding: value }))],
                  ['Parsed CV', settings.showParsedCv, (value: boolean) => setSettings((current) => ({ ...current, showParsedCv: value }))],
                  ['Match details', settings.showMatchDetails, (value: boolean) => setSettings((current) => ({ ...current, showMatchDetails: value }))],
                ] as Array<[string, boolean, (value: boolean) => void]>).map(([label, checked, onChange]) => (
                  <div key={label} className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
                    <Label htmlFor={String(label)} className="text-sm font-medium text-foreground">{String(label)}</Label>
                    <Switch id={String(label)} checked={checked} onCheckedChange={onChange} />
                  </div>
                ))}
              </div>
              <div className="space-y-3">
                <p className="text-sm font-medium text-foreground">Rewrite tone</p>
                <ToggleGroup type="single" value={settings.rewriteTone} onValueChange={(value) => value && setSettings((current) => ({ ...current, rewriteTone: value as OptimizeRewriteTone }))} className="flex flex-wrap gap-2">
                  <ToggleGroupItem value="professional" variant="outline" className="rounded-full border px-4">Professional</ToggleGroupItem>
                  <ToggleGroupItem value="confident" variant="outline" className="rounded-full border px-4">Confident</ToggleGroupItem>
                  <ToggleGroupItem value="concise" variant="outline" className="rounded-full border px-4">Concise</ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div className="space-y-3">
                <p className="text-sm font-medium text-foreground">Rewrite style</p>
                <ToggleGroup type="single" value={settings.rewriteStyle} onValueChange={(value) => value && setSettings((current) => ({ ...current, rewriteStyle: value as OptimizeRewriteStyle }))} className="flex flex-wrap gap-2">
                  <ToggleGroupItem value="ATS-safe" variant="outline" className="rounded-full border px-4">ATS Safe</ToggleGroupItem>
                  <ToggleGroupItem value="balanced" variant="outline" className="rounded-full border px-4">Balanced</ToggleGroupItem>
                  <ToggleGroupItem value="impact-focused" variant="outline" className="rounded-full border px-4">Impact Focused</ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        defaultMode="login"
        title="Sign in to use Optimize CV"
        description="Create an account or sign in to analyze your CV, save rewrite state, and preview the optimized result."
        onSuccess={() => {
          setLoginOpen(false)
          setError('')
        }}
      />
    </div>
  )
}
