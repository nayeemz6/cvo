'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import {
  ArrowLeft,
  Check,
  Eye,
  FileStack,
  History,
  Loader2,
  RefreshCcw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react'

import { LoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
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
  clearOptimizeHistory,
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
import { consumeToolUsage, getToolUsageStatus } from '@/lib/tool-usage'
import { usePremium } from '@/lib/premium-context'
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

const DEFAULT_SETTINGS: OptimizeSettingsState = {
  showSuggestions: true,
  rewriteFlow: true,
  strictGrounding: true,
  showParsedCv: true,
  showMatchDetails: true,
  rewriteTone: 'professional',
  rewriteStyle: 'ATS-safe',
}

const GENERAL_MODE_SETTINGS: OptimizeSettingsState = {
  showSuggestions: true,
  rewriteFlow: true,
  strictGrounding: true,
  showParsedCv: false,
  showMatchDetails: false,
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
    .split(/[_-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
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
    ...projects.map((entry) =>
      [
        [readString(entry.name), readString(entry.role)].filter(Boolean).join(' - '),
        pickFirstString(entry.description_final, entry.description_ai, entry.description_raw, entry.description),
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
    projects: projects.map((entry) => ({
      name: readString(entry.name) || undefined,
      role: readString(entry.role) || undefined,
      description: pickFirstString(entry.description_final, entry.description_ai, entry.description_raw, entry.description) || undefined,
      technologies: readStringArray(entry.technologies),
      link: readString(entry.link) || undefined,
    })),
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
  return readString(editedRewrites[rewriteId]) || pickFirstString(rewrite.rewritten, rewrite.content, rewrite.suggested_change)
}

function collectAcceptedRewriteTexts(rewrites: Record<string, unknown>[], acceptedRewriteIds: string[], editedRewrites: Record<string, string>) {
  return rewrites
    .filter((rewrite) => acceptedRewriteIds.includes(getRewriteId(rewrite)))
    .map((rewrite) => getEditedRewriteValue(rewrite, editedRewrites))
    .filter(Boolean)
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

function formatTimestamp(value: string) {
  if (!value) {
    return ''
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString()
}

function renderValueList(value: unknown) {
  return readArray(value)
    .map((item) => {
      if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
        return String(item).trim()
      }

      const record = readRecord(item)
      return record ? pickFirstString(record.requirement, record.title, record.name, record.text, record.notes) || JSON.stringify(record) : ''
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
        <Badge variant="outline">{items.length}</Badge>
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
              <div className="flex items-start justify-between gap-3">
                <p className="whitespace-pre-wrap">{item}</p>
                {highlighted ? <Badge className="shrink-0 bg-amber-500 text-white hover:bg-amber-500">Updated</Badge> : null}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function OptimizeCvWorkspace({ mode = 'advanced' }: { mode?: 'general' | 'advanced' }) {
  const { user, profile } = useUserAuth()
  const { isPremiumUser, openPremiumDialog, premiumEnabled, premiumSettings } = usePremium()
  const [loginOpen, setLoginOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  const [previewHtml, setPreviewHtml] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [downloadingPreview, setDownloadingPreview] = useState(false)
  const [availableTemplates, setAvailableTemplates] = useState<CvTemplateOption[]>(DEFAULT_CV_TEMPLATES)
  const [selectedFinalTemplateId, setSelectedFinalTemplateId] = useState(DEFAULT_CV_TEMPLATES[0].id)
  const [wallet, setWallet] = useState<WalletResponse | null>(null)
  const [savedBuildSource, setSavedBuildSource] = useState<SavedBuildCvSource | null>(null)
  const [buildSourceLoading, setBuildSourceLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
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
  const [clearLoading, setClearLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [usageStatus, setUsageStatus] = useState<Awaited<ReturnType<typeof getToolUsageStatus>> | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const isGeneralMode = mode === 'general'
  const effectiveSettings = isGeneralMode ? GENERAL_MODE_SETTINGS : settings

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
  const optimizedSourceAvailable = Boolean(rewriteCandidates.length || finalStructuredCv || finalRenderText || hasHistoryContent(historyState))
  const showOptimizedSourceCard = optimizedSourceAvailable
  const showBuildSourceCard = !buildSourceLoading && Boolean(savedBuildSource)
  const showOnlyUploadSource = !showOptimizedSourceCard && !showBuildSourceCard
  const limitEnabled = premiumSettings.cvOptimizerDailyLimitEnabled
  const hasUnlimitedAccess = premiumEnabled && isPremiumUser
  const historyHasOutputs = {
    analysis: Boolean(historyState?.jobAnalysis || historyState?.matchReport || historyState?.normalizedCv),
    rewrites: Boolean(historyState?.rewrites.length),
    final: Boolean(historyState?.finalStructuredCv || historyState?.finalRenderText),
  }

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

      setHistoryLoading(true)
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
          setHistoryLoading(false)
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
          setPreviewHtml(html)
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

  const resetSessionState = () => {
    setJobDescription('')
    setAnalysisNormalizedCv(null)
    setJobAnalysis(null)
    setMatchReport(null)
    setSuggestions([])
    setSelectedSuggestionIds([])
    setRewriteCandidates([])
    setAcceptedRewriteIds([])
    setRejectedRewriteIds([])
    setEditedRewrites({})
    setFinalStructuredCv(null)
    setFinalRenderText('')
    setHistoryState(null)
    setPreviewHtml('')
    setPreviewError('')
    setPreviewMode(false)
    setSelectedFinalTemplateId(normalizeCvTemplateId(DEFAULT_CV_TEMPLATES[0].id, selectableTemplates))
    setUploadedFile(null)
    setSourceType(savedBuildSource ? 'build' : 'upload')
  }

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
      const usageResult = await consumeToolUsage({
        tool: 'cvOptimizer',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings,
      })

      setUsageStatus(usageResult.status)

      if (!usageResult.allowed) {
        const limitMessage =
          usageResult.status.limit === null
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

  const handleGeneralOptimize = async () => {
    if (!requireSignedIn()) {
      return
    }

    if (!jobDescription.trim()) {
      setError('Paste the job description before optimizing.')
      setSuccess('')
      return
    }

    setAnalyzeLoading(true)
    setRewriteLoading(true)
    setApplyLoading(true)
    setError('')
    setSuccess('')

    try {
      const usageResult = await consumeToolUsage({
        tool: 'cvOptimizer',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings,
      })

      setUsageStatus(usageResult.status)

      if (!usageResult.allowed) {
        const limitMessage =
          usageResult.status.limit === null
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
      const analysisResponse = await analyzeJobFit({
        raw_cv_text: rawCvText || undefined,
        structured_cv: structuredCv || undefined,
        job_description: jobDescription.trim(),
        target_role: targetRole || undefined,
        options: {
          strict_mode: GENERAL_MODE_SETTINGS.strictGrounding,
          include_suggestions: true,
          include_scores: true,
          include_keyword_gaps: true,
        },
      })

      const normalizedAnalysis = normalizeAnalysisResponse(analysisResponse)

      if (!normalizedAnalysis.normalizedCv || !normalizedAnalysis.jobAnalysis || !normalizedAnalysis.matchReport) {
        throw new Error('The backend did not return complete analysis data for general mode.')
      }

      applyAnalysisState(normalizedAnalysis)

      const autoSelectedSuggestionIds = normalizedAnalysis.suggestions
        .map((suggestion) => getSuggestionId(suggestion))
        .filter(Boolean)

      if (autoSelectedSuggestionIds.length === 0) {
        throw new Error('The backend did not return any suggestions to build an optimized CV.')
      }

      setSelectedSuggestionIds(autoSelectedSuggestionIds)

      const rewriteResponse = await rewriteSections({
        normalized_cv: normalizedAnalysis.normalizedCv,
        job_analysis: normalizedAnalysis.jobAnalysis,
        match_report: normalizedAnalysis.matchReport,
        section_suggestions: normalizedAnalysis.suggestions,
        selected_suggestion_ids: autoSelectedSuggestionIds,
        selected_targets: normalizedAnalysis.suggestions
          .filter((suggestion) => autoSelectedSuggestionIds.includes(getSuggestionId(suggestion)))
          .map((suggestion) => ({
            section: pickFirstString(suggestion.section),
            target_item_id: pickFirstString(suggestion.target_item_id) || null,
            target_bullet_index: readNumber(suggestion.target_bullet_index),
            suggestion_id: getSuggestionId(suggestion) || null,
          })),
        options: {
          tone: GENERAL_MODE_SETTINGS.rewriteTone,
          style: GENERAL_MODE_SETTINGS.rewriteStyle,
          spelling: 'uk',
          max_length: 'medium',
          preserve_brevity: true,
          strict_grounding: GENERAL_MODE_SETTINGS.strictGrounding,
        },
      })

      const normalizedRewrites = normalizeRewriteResponse(rewriteResponse)

      if (normalizedRewrites.rewrites.length === 0) {
        throw new Error('The backend did not return rewrite candidates.')
      }

      applyRewriteState(normalizedRewrites, autoSelectedSuggestionIds)

      const autoAcceptedRewriteIds = normalizedRewrites.rewrites
        .map((rewrite) => getRewriteId(rewrite))
        .filter(Boolean)

      if (autoAcceptedRewriteIds.length === 0) {
        throw new Error('The backend did not return any valid rewrites to apply.')
      }

      setAcceptedRewriteIds(autoAcceptedRewriteIds)

      const applyResponse = await applyRewrites({
        normalized_cv: normalizedAnalysis.normalizedCv,
        rewrites: normalizedRewrites.rewrites,
        accepted_rewrite_ids: autoAcceptedRewriteIds,
        accepted_rewrites: normalizedRewrites.rewrites.filter((rewrite) =>
          autoAcceptedRewriteIds.includes(getRewriteId(rewrite))
        ),
        merge_strategy: 'replace',
        edited_rewrites: {},
      })

      const normalizedApply = normalizeApplyResponse(applyResponse)

      if (!normalizedApply.finalStructuredCv && !normalizedApply.finalRenderText) {
        throw new Error('The backend did not return an optimized CV preview.')
      }

      setFinalStructuredCv(normalizedApply.finalStructuredCv)
      setFinalRenderText(normalizedApply.finalRenderText)
      setHistoryState((current) =>
        current
          ? {
              ...current,
              selectedSuggestionIds: autoSelectedSuggestionIds,
              rewrites: normalizedRewrites.rewrites,
              acceptedRewriteIds: autoAcceptedRewriteIds,
              rejectedRewriteIds: [],
              editedRewrites: {},
              finalStructuredCv: normalizedApply.finalStructuredCv,
              finalRenderText: normalizedApply.finalRenderText,
              finalTemplateId: selectedFinalTemplateId,
            }
          : current
      )
      setSuccess('Your CV has been optimized.')
    } catch (generalOptimizeError) {
        setError(
          normalizeWebToolErrorMessage(
            generalOptimizeError,
            'CV Optimizer is temporarily unavailable right now. Please try again shortly.'
          )
        )
    } finally {
      setAnalyzeLoading(false)
      setRewriteLoading(false)
      setApplyLoading(false)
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
      setSuccess('Rewrite candidates are ready.')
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
      const acceptedRewrites = rewriteCandidates
        .filter((rewrite) => acceptedRewriteIds.includes(getRewriteId(rewrite)))
        .map((rewrite) => {
          const rewriteId = getRewriteId(rewrite)
          const editedValue = readString(editedRewrites[rewriteId])

          return editedValue ? { ...rewrite, rewritten: editedValue } : rewrite
        })

      const response = await applyRewrites({
        normalized_cv: analysisNormalizedCv,
        rewrites: rewriteCandidates.map((rewrite) => {
          const rewriteId = getRewriteId(rewrite)
          const editedValue = readString(editedRewrites[rewriteId])
          return editedValue ? { ...rewrite, rewritten: editedValue } : rewrite
        }),
        accepted_rewrite_ids: acceptedRewriteIds,
        accepted_rewrites: acceptedRewrites,
        merge_strategy: 'replace',
        edited_rewrites: editedRewrites,
      })

      const normalized = normalizeApplyResponse(response)

      if (!normalized.finalStructuredCv && !normalized.finalRenderText) {
        throw new Error('The backend did not return an optimized CV preview.')
      }

      setFinalStructuredCv(normalized.finalStructuredCv)
      setFinalRenderText(normalized.finalRenderText)
      setHistoryState((current) =>
        current
          ? {
              ...current,
              rewrites: rewriteCandidates,
              acceptedRewriteIds,
              rejectedRewriteIds,
              editedRewrites,
              finalStructuredCv: normalized.finalStructuredCv,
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

  const handleClear = async () => {
    if (!requireSignedIn()) {
      return
    }

    setClearLoading(true)
    setError('')
    setSuccess('')

    try {
      await clearOptimizeHistory()
      resetSessionState()
      setSuccess('Optimize CV session cleared.')
    } catch (clearError) {
      setError(getErrorMessage(clearError))
    } finally {
      setClearLoading(false)
    }
  }

  const handleDownloadPreview = async () => {
    setPreviewError('')
    setDownloadingPreview(true)

    try {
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

  if (previewMode) {
    return (
      <div className="space-y-6">
        <Card className="border-border/70 bg-background p-5 sm:p-6">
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
              <Button type="button" variant="outline" onClick={handleDownloadPreview} disabled={downloadingPreview}>
                {downloadingPreview ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Download PDF
              </Button>
            </div>
          </div>
        </Card>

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

            <div className="flex flex-wrap items-center gap-2 self-start">
              <Button type="button" variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
                <History className="mr-2 h-4 w-4" />
                History
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleClear} disabled={clearLoading}>
              {clearLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Clear
            </Button>
          </div>
        </div>
      </Card>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent className="w-full sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Optimize history</SheetTitle>
            <SheetDescription>We keep your latest optimize session here so you can resume where you left off.</SheetDescription>
          </SheetHeader>

          <div className="mt-6 space-y-4">
            {historyLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading saved optimize session...
              </div>
            ) : historyState && hasHistoryContent(historyState) ? (
              <Card className="border-border/70 bg-background p-5">
                <div className="space-y-4 text-sm">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target role</p>
                      <p className="mt-1 font-medium text-foreground">{historyState.targetRole || 'Not saved'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Saved</p>
                      <p className="mt-1 font-medium text-foreground">{formatTimestamp(historyState.savedAt) || 'Just now'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Selected suggestions</p>
                      <p className="mt-1 font-medium text-foreground">{historyState.selectedSuggestionIds.length}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Accepted rewrites</p>
                      <p className="mt-1 font-medium text-foreground">{historyState.acceptedRewriteIds.length}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {historyHasOutputs.analysis ? <Badge variant="outline">Analysis</Badge> : null}
                    {historyHasOutputs.rewrites ? <Badge variant="outline">Rewrite candidates</Badge> : null}
                    {historyHasOutputs.final ? <Badge variant="outline">Final optimized CV</Badge> : null}
                  </div>
                </div>
              </Card>
            ) : (
              <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                No saved optimize session yet.
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {success ? <p className="text-sm text-emerald-700">{success}</p> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card className="border-border/70 bg-background p-5 sm:p-6">
            <div className="space-y-5">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-foreground">CV source</h3>
                <p className="mt-1 text-sm text-muted-foreground">Pick exactly which CV source you want to optimize.</p>
              </div>
                {limitEnabled && user && usageStatus?.limited && !hasUnlimitedAccess ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    {usageStatus.reached
                      ? `You have used all ${usageStatus.limit} free CV Optimizer runs for today.`
                      : `${usageStatus.remaining} of ${usageStatus.limit} free CV Optimizer runs left today.`}
                  </div>
                ) : limitEnabled && !user ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                  Sign in to use CV Optimizer. Free accounts can run it up to {premiumSettings.freeDailyToolLimit} times per day.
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

          <Card className="border-border/70 bg-background p-5 sm:p-6">
            <div className="space-y-4">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-foreground">Job description</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {isGeneralMode
                    ? 'Paste the target role description. General mode will analyze, rewrite, and apply changes in one pass.'
                    : 'Paste the target role description. Analysis will not run without it.'}
                </p>
              </div>
              <Textarea value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste the full job description here" className="min-h-52" />
              <Button
                type="button"
                size="lg"
                onClick={isGeneralMode ? handleGeneralOptimize : handleAnalyze}
                disabled={analyzeLoading || rewriteLoading || applyLoading}
              >
                {analyzeLoading || rewriteLoading || applyLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : isGeneralMode ? (
                  <Sparkles className="mr-2 h-4 w-4" />
                ) : (
                  <RefreshCcw className="mr-2 h-4 w-4" />
                )}
                {isGeneralMode ? 'Optimize CV' : 'Run analysis'}
              </Button>
            </div>
          </Card>

          {jobAnalysis ? (
            <Card className="border-border/70 bg-background p-5 sm:p-6">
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
                      <p className="mt-2 text-sm font-medium text-foreground">{value || 'Not detected'}</p>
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
                  {pickFirstString(analysisNormalizedCv.parser_source) ? <Badge variant="outline">{pickFirstString(analysisNormalizedCv.parser_source)}</Badge> : null}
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

          {effectiveSettings.showSuggestions && !isGeneralMode && suggestions.length > 0 ? (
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
                          <div className="space-y-2">
                            <p className="font-medium text-foreground">{pickFirstString(suggestion.title, suggestion.suggested_change) || 'Suggestion'}</p>
                            {pickFirstString(suggestion.reason) ? <p className="text-sm text-muted-foreground">{pickFirstString(suggestion.reason)}</p> : null}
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

          {effectiveSettings.rewriteFlow && !isGeneralMode && rewriteCandidates.length > 0 ? (
            <Card className="border-border/70 bg-background p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-serif text-2xl font-semibold text-foreground">Rewrite candidates</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Accept the rewrites you want, edit the text inline, then apply them to the final CV.</p>
                  </div>
                  <Badge variant="outline">{acceptedRewriteIds.length} accepted</Badge>
                </div>
                <div className="space-y-4">
                  {rewriteCandidates.map((rewrite) => {
                    const rewriteId = getRewriteId(rewrite)
                    const accepted = acceptedRewriteIds.includes(rewriteId)
                    const rewrittenValue = getEditedRewriteValue(rewrite, editedRewrites)

                    return (
                      <div key={rewriteId || rewrittenValue} className="rounded-2xl border border-border bg-background p-5">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="space-y-3">
                            <div className="flex flex-wrap gap-2">
                              {pickFirstString(rewrite.status) ? <Badge variant="outline">{toTitleCase(pickFirstString(rewrite.status))}</Badge> : null}
                              {pickFirstString(rewrite.confidence) ? <Badge variant="outline">{toTitleCase(pickFirstString(rewrite.confidence))} confidence</Badge> : null}
                            </div>
                            {pickFirstString(rewrite.original) ? <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">{pickFirstString(rewrite.original)}</div> : null}
                          </div>
                          <Button type="button" variant={accepted ? 'default' : 'outline'} onClick={() => setAcceptedRewriteIds((current) => accepted ? current.filter((item) => item !== rewriteId) : [...current, rewriteId])}>
                            {accepted ? <Check className="mr-2 h-4 w-4" /> : null}
                            {accepted ? 'Accepted' : 'Accept'}
                          </Button>
                        </div>
                        <div className="mt-4 space-y-3">
                          <Textarea value={rewrittenValue} onChange={(event) => setEditedRewrites((current) => ({ ...current, [rewriteId]: event.target.value }))} className="min-h-28" />
                          {pickFirstString(rewrite.explanation) ? <p className="text-sm text-muted-foreground">{pickFirstString(rewrite.explanation)}</p> : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="flex justify-end">
                  <Button type="button" onClick={handleApplyRewrites} disabled={applyLoading || acceptedRewriteIds.length === 0}>
                    {applyLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                    Apply Accepted Rewrites
                  </Button>
                </div>
              </div>
            </Card>
          ) : null}

          {(finalStructuredCv || finalRenderText) ? (
            <Card className="border-border/70 bg-background p-5 sm:p-6">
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
                {finalRenderText ? <div className="rounded-2xl border border-border bg-muted/20 px-4 py-4 text-sm text-foreground whitespace-pre-wrap">{finalRenderText}</div> : null}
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

        {!isGeneralMode ? (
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
        ) : null}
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
