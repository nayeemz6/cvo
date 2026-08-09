'use client'

import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { ToolRelatedPosts } from '@/components/tool-related-posts'
import { AdSlot } from '@/components/ads/ad-slot'
import { LoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useEffect, useState } from 'react'
import { Upload, CheckCircle2, Loader2, FileStack, FileText } from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { usePremium } from '@/lib/premium-context'
import { normalizeWebToolErrorMessage } from '@/lib/web-error-messages'
import { getLastBuildCvId } from '@/lib/build-cv-cache'
import { getBuildCv, listBuildCvs } from '@/lib/services/build-cv-service'
import { analyzeAtsCompatibility, extractCvText, extractCvTextContent, type ATSAnalysisResult, type ATSResponse } from '@/lib/services/cv-service'
import { getPremiumSettings } from '@/lib/services/premium-service'
import { checkToolUsageAllowance, getToolUsageStatus, recordSuccessfulToolUsage } from '@/lib/tool-usage'
import { useUserAuth } from '@/lib/user-auth-context'
import { mergePremiumSettings } from '@/lib/premium'

const IRRELEVANT_MISSING_KEYWORDS = new Set([
  'apply',
  'benefits',
  'company',
  'description',
  'developer',
  'employment',
  'full-time',
  'full time',
  'hybrid',
  'highly',
  'inc',
  'join',
  'job',
  'level',
  'london',
  'looking',
  'manager',
  'new',
  'performance',
  'requirements',
  'responsibilities',
  'role',
  'salary',
  'skills',
  'team',
  'title',
  'type',
  'uk',
  'york',
])

function normalizeKeyword(keyword: string) {
  return keyword.trim().toLowerCase()
}

function isUsefulMissingKeyword(keyword: string) {
  const normalized = normalizeKeyword(keyword)
  const raw = keyword.trim()

  if (!normalized) return false
  if (normalized.length < 4 && !/^[a-z0-9+#.]{2,}$/i.test(raw)) return false
  if (/^\d+$/.test(normalized)) return false
  if (IRRELEVANT_MISSING_KEYWORDS.has(normalized)) return false
  if (/^[£$€]\s*\d/.test(normalized)) return false
  if (/^(remote|onsite|on-site|contract|permanent|temporary)$/i.test(normalized)) return false
  if (!/[a-z]/.test(normalized)) return false

  return true
}

function dedupeKeywords(keywords: string[]) {
  const seen = new Set<string>()

  return keywords.filter((keyword) => {
    const normalized = normalizeKeyword(keyword)
    if (!normalized || seen.has(normalized)) {
      return false
    }

    seen.add(normalized)
    return true
  })
}

function filterMissingKeywords(matched: string[], missing: string[]) {
  const matchedSet = new Set(matched.map(normalizeKeyword))
  return dedupeKeywords(missing).filter((keyword) => {
    const normalized = normalizeKeyword(keyword)
    return isUsefulMissingKeyword(keyword) && !matchedSet.has(normalized)
  })
}

function filterSuggestions(items: string[]) {
  return dedupeKeywords(
    items.filter((item) => {
      const normalized = normalizeKeyword(item)
      return normalized.length >= 12 && normalized.length <= 180 && !IRRELEVANT_MISSING_KEYWORDS.has(normalized)
    })
  )
}

function getAtsScoreSummary(score: number, missingCount: number) {
  if (score >= 80) {
    return missingCount > 0
      ? 'Strong ATS fit. Tighten the remaining keyword gaps before applying.'
      : 'Strong ATS fit. The backend found broad alignment with the job description.'
  }

  if (score >= 60) {
    return missingCount > 0
      ? 'Good fit, with clear room to improve the missing keyword coverage.'
      : 'Good fit. Improve the weaker evidence areas to lift the final score.'
  }

  if (score >= 35) {
    return missingCount > 0
      ? 'Moderate fit. The biggest opportunity is adding clearer evidence for missing role keywords.'
      : 'Moderate fit. The backend found partial evidence, but it needs stronger wording.'
  }

  return missingCount > 0
    ? 'Low ATS fit for this role. Start with the missing keywords and then strengthen evidence.'
    : 'Low ATS fit. The response shows limited direct evidence, even without explicit keyword gaps.'
}

function readNumber(value: unknown) {
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? Math.round(numeric) : 0
}

function toDisplayLabel(value: string) {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/\bAi\b/g, 'AI')
    .replace(/\bCv\b/g, 'CV')
    .replace(/\bAts\b/g, 'ATS')
}

function readAnalysisList(value: unknown) {
  return readTextList(value).filter((item) => item.trim().length > 0)
}

function readRequirementBadges(value: unknown) {
  const records = readRecordArray(value)
  if (records.length === 0) {
    return readTextList(value).map((label) => ({ label, confidence: '' }))
  }

  return records
    .map((record) => ({
      label: readApiText(record),
      confidence: readApiText(record.source_confidence),
    }))
    .filter((item) => item.label)
}

type AtsSourceMode = 'upload' | 'saved'

interface SavedCvSource {
  id: string
  label: string
  summary: string
  structuredCv: Record<string, unknown>
  cvText: string
}

function readRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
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
    readApiText(record.text) ||
    readApiText(record.content) ||
    readApiText(record.description) ||
    readApiText(record.title) ||
    readApiText(record.name) ||
    readApiText(record.notes)
  )
}

function readStringArray(value: unknown) {
  return (Array.isArray(value) ? value : [])
    .map((item) => readApiText(item))
    .filter(Boolean)
}

function readTextList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => readTextList(item)).filter(Boolean)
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

function pickFirstString(...values: unknown[]) {
  for (const value of values) {
    const candidate = readApiText(value)
    if (candidate) {
      return candidate
    }
  }

  return ''
}

function normalizeSavedDraftIds(value: unknown) {
  const candidates = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? [
          ...((value as { items?: unknown[] }).items || []),
          ...((value as { results?: unknown[] }).results || []),
          ...((value as { build_cvs?: unknown[] }).build_cvs || []),
          ...((value as { cvs?: unknown[] }).cvs || []),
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
  if (value === null || value === undefined) return

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const text = String(value).trim()
    if (text) lines.push(text)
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

function normalizeSavedCvSource(cvId: string, value: unknown): SavedCvSource {
  const record = readRecord(value) || {}
  const personalInfo = readRecord(record.personal_info) || {}
  const target = readRecord(record.target) || {}
  const skills = readRecord(record.skills) || {}
  const workExperience = readRecordArray(record.work_experience)
  const education = readRecordArray(record.education)
  const projects = readRecordArray(record.projects)

  const summary =
    pickFirstString(target.summary_final, target.summary_ai, target.summary_raw, target.summary) ||
    'Saved Build CV draft'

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
      bullets: pickFirstTextList(entry.final_bullets, entry.ai_generated_bullets, entry.responsibilities_raw, entry.bullets),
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
    skills: readStringArray(skills.skills || skills.skills_final || skills.skills_ai_suggested || skills.skills_raw),
    projects: projects.map((entry) => ({
      name: readString(entry.name) || undefined,
      role: readString(entry.role) || undefined,
      description: pickFirstTextList(entry.description_final, entry.description_ai, entry.description_raw, entry.description).join('\n') || undefined,
      technologies: readStringArray(entry.technologies),
      link: readString(entry.link) || undefined,
    })),
  }

  const lines: string[] = []
  flattenToLines(structuredCv, lines)

  return {
    id: cvId,
    label: pickFirstString(record.version_name, target.target_role, personalInfo.full_name) || 'Saved CV draft',
    summary,
    structuredCv,
    cvText: lines.join('\n').trim(),
  }
}

export default function ATSChecker() {
  const { user } = useUserAuth()
  const { isPremiumUser, openPremiumDialog, premiumSettings } = usePremium()
  const [effectivePremiumSettings, setEffectivePremiumSettings] = useState(premiumSettings)
  const premiumOnly = effectivePremiumSettings.premiumEnabled
    && effectivePremiumSettings.premiumToolsOnly
    && effectivePremiumSettings.atsCheckerPremiumOnly
  const limitEnabled = premiumOnly || effectivePremiumSettings.atsCheckerDailyLimitEnabled
  const hasUnlimitedAccess = effectivePremiumSettings.premiumEnabled && isPremiumUser
  const [sourceMode, setSourceMode] = useState<AtsSourceMode>('upload')
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [savedCvLoading, setSavedCvLoading] = useState(false)
  const [savedCvOptions, setSavedCvOptions] = useState<SavedCvSource[]>([])
  const [selectedSavedCvId, setSelectedSavedCvId] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [analyzed, setAnalyzed] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ATSResponse | null>(null)
  const [analysisResult, setAnalysisResult] = useState<ATSAnalysisResult | null>(null)
  const [usageStatus, setUsageStatus] = useState<Awaited<ReturnType<typeof getToolUsageStatus>> | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [extractedTextOpen, setExtractedTextOpen] = useState(false)
  const [analyzedCvText, setAnalyzedCvText] = useState('')

  useEffect(() => {
    setEffectivePremiumSettings(premiumSettings)
  }, [premiumSettings])

  useEffect(() => {
    const syncUsageStatus = async () => {
      const latestPremiumSettings = mergePremiumSettings(await getPremiumSettings().catch(() => premiumSettings))
      setEffectivePremiumSettings(latestPremiumSettings)
      const nextStatus = await getToolUsageStatus({
        tool: 'atsChecker',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings: latestPremiumSettings,
      })
      setUsageStatus(nextStatus)
    }

    void syncUsageStatus()
  }, [isPremiumUser, premiumSettings, user?.uid])

  useEffect(() => {
    let active = true

    const loadSavedCvs = async () => {
      if (!user) {
        setSavedCvOptions([])
        setSelectedSavedCvId('')
        return
      }

      setSavedCvLoading(true)

      try {
        const drafts = await listBuildCvs()
        const normalizedDraftIds = normalizeSavedDraftIds(drafts)
        const cachedDraftId = getLastBuildCvId(user.uid)
        const candidateIds = [cachedDraftId, ...normalizedDraftIds].filter(
          (value, index, array): value is string => Boolean(value) && array.indexOf(value) === index
        )

        const details = await Promise.all(
          candidateIds.map(async (cvId) => {
            try {
              const draft = await getBuildCv(cvId)
              return normalizeSavedCvSource(cvId, draft)
            } catch {
              return null
            }
          })
        )

        if (!active) return

        const nextOptions = details.filter((item): item is SavedCvSource => Boolean(item))
        setSavedCvOptions(nextOptions)
        setSelectedSavedCvId((current) => current || nextOptions[0]?.id || '')
      } catch {
        if (active) {
          setSavedCvOptions([])
          setSelectedSavedCvId('')
        }
      } finally {
        if (active) {
          setSavedCvLoading(false)
        }
      }
    }

    void loadSavedCvs()

    return () => {
      active = false
    }
  }, [user])

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setUploadedFile(e.target.files[0])
      setError('')
      setAnalyzedCvText('')
      setAnalyzed(false)
      setResult(null)
      setAnalysisResult(null)
    }
  }

  const handleAnalyze = async () => {
    if (sourceMode === 'upload' && !uploadedFile) {
      setError('Please upload your CV first.')
      return
    }

    if (sourceMode === 'saved' && !selectedSavedCvId) {
      setError('Please select one of your saved CVs first.')
      return
    }

    if (!jobDescription.trim()) {
      setError('Please paste the job description you want to match against.')
      return
    }

    if (!user) {
      setError('Please sign in to use ATS Checker.')
      setLoginOpen(true)
      return
    }

    setIsSubmitting(true)
    setError('')

    try {
      const latestPremiumSettings = mergePremiumSettings(await getPremiumSettings().catch(() => effectivePremiumSettings))
      setEffectivePremiumSettings(latestPremiumSettings)

      const usageResult = await checkToolUsageAllowance({
        tool: 'atsChecker',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings: latestPremiumSettings,
      })

      setUsageStatus(usageResult.status)

      if (!usageResult.allowed) {
        const limitMessage =
          usageResult.status.premiumRequired
            ? 'ATS Checker requires a Pro subscription.'
            : usageResult.status.limit === null
            ? 'Daily usage is currently unavailable.'
            : latestPremiumSettings.premiumEnabled
              ? `You have reached your ${usageResult.status.limit} free ATS Checker runs for today. Upgrade to Pro for unlimited access.`
              : `You have used all ${usageResult.status.limit} free ATS Checker runs for today. Please come back tomorrow.`

        setError(limitMessage)
        toast.error(
          usageResult.status.premiumRequired
            ? 'ATS Checker requires a Pro subscription.'
            : usageResult.status.limit === null
            ? 'Daily usage is currently unavailable.'
            : latestPremiumSettings.premiumEnabled
              ? `You have reached your ${usageResult.status.limit} free ATS Checker runs for today. Upgrade to Pro for unlimited access.`
              : `You have used all ${usageResult.status.limit} free ATS Checker runs for today. Please come back tomorrow.`
        )

        if (latestPremiumSettings.premiumEnabled) {
          openPremiumDialog()
        }

        return
      }

      const selectedSavedCv =
        sourceMode === 'saved'
          ? savedCvOptions.find((item) => item.id === selectedSavedCvId) || null
          : null

      const extractedUploadText =
        sourceMode === 'upload' && uploadedFile
          ? extractCvTextContent(await extractCvText(uploadedFile))
          : ''

      const atsAnalysis = await analyzeAtsCompatibility({
        raw_cv_text: sourceMode === 'upload' ? extractedUploadText : selectedSavedCv?.cvText || '',
        structured_cv: sourceMode === 'saved' ? selectedSavedCv?.structuredCv || null : null,
        job_description: jobDescription.trim(),
        target_role: sourceMode === 'saved' ? selectedSavedCv?.label || null : null,
      })

      try {
        const nextUsageStatus = await recordSuccessfulToolUsage({
          tool: 'atsChecker',
          userId: user.uid,
          isPremiumUser,
          premiumSettings: latestPremiumSettings,
          status: usageResult.status,
        })
        setUsageStatus(nextUsageStatus)
      } catch (usageError) {
        console.error('Unable to record successful ATS Checker usage:', usageError)
      }

      setAnalyzedCvText(sourceMode === 'upload' ? extractedUploadText : selectedSavedCv?.cvText || '')
      setAnalysisResult(atsAnalysis)
      setResult(atsAnalysis.ats)
      setAnalyzed(true)
    } catch (submissionError) {
      setResult(null)
      setAnalysisResult(null)
      setAnalyzed(false)
        setError(
          normalizeWebToolErrorMessage(
            submissionError,
            'ATS Checker is temporarily unavailable right now. Please try again shortly.'
          )
        )
    } finally {
      setIsSubmitting(false)
    }
  }

  const atsScore = result?.score ?? 0
  const matchedKeywords = dedupeKeywords(result?.matched_keywords ?? [])
  const missingKeywords = filterMissingKeywords(matchedKeywords, result?.missing_keywords ?? [])
  const suggestions = filterSuggestions(result?.suggestions ?? [])
  const scoreSummary = getAtsScoreSummary(atsScore, missingKeywords.length)
  const normalizedCv = analysisResult?.normalized_cv || null
  const matchReport = analysisResult?.match_report || null
  const parserConfidence = readNumber(normalizedCv?.parser_confidence_score)
  const parserSource = readApiText(normalizedCv?.parser_source)
  const lowConfidenceSections = readAnalysisList(normalizedCv?.low_confidence_sections)
  const parserRecommendations = readAnalysisList(normalizedCv?.review_recommendations)
  const highPriorityFixes = readAnalysisList(matchReport?.high_priority_fixes)
  const quickWins = readAnalysisList(matchReport?.quick_wins)
  const displayHighPriorityFixes = highPriorityFixes.length > 0 ? highPriorityFixes : suggestions
  const missingRequirementBadges = readRequirementBadges(matchReport?.missing_requirements)
  const scoreSummaryItems = [
    {
      label: 'Overall Match',
      value: readNumber(matchReport?.overall_match_score ?? atsScore),
      className: 'border-primary/30 bg-primary/5 text-primary',
    },
    {
      label: 'ATS Score',
      value: readNumber(matchReport?.ATS_score_estimate ?? atsScore),
      className: 'border-blue-500/30 bg-blue-50 text-blue-700',
    },
    {
      label: 'Keyword Match',
      value: readNumber(matchReport?.keyword_match_score ?? result?.keyword_match_percentage),
      className: 'border-amber-500/30 bg-amber-50 text-amber-700',
    },
    {
      label: 'Content Strength',
      value: readNumber(matchReport?.content_strength_score),
      className: 'border-violet-500/30 bg-violet-50 text-violet-700',
    },
  ]

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        {/* Page Header */}
        <section className="bg-background border-b border-border py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h1 className="font-serif text-4xl font-bold text-foreground mb-2">ATS Compatibility Checker</h1>
            <p className="text-lg text-muted-foreground">
              Check if your CV will pass through Applicant Tracking Systems.
            </p>
          </div>
        </section>

        {/* Ad Slot */}
        <section className="bg-muted py-4 border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="ats-top" />
          </div>
        </section>

        {/* Main Content */}
        <section className="py-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Input Section */}
              <div className="lg:col-span-1 space-y-6">
                <Card className="p-6">
                  <h2 className="font-serif text-xl font-bold text-foreground mb-4">
                    Upload & Analyze
                  </h2>

                  <div className="space-y-4">
                    {limitEnabled && user && usageStatus?.limited && !hasUnlimitedAccess ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                        {usageStatus.premiumRequired
                          ? 'ATS Checker requires a Pro subscription.'
                          : usageStatus.reached
                          ? `You have used all ${usageStatus.limit} free ATS Checker runs for today.`
                          : `${usageStatus.remaining} of ${usageStatus.limit} free ATS Checker runs left today.`}
                      </div>
                    ) : limitEnabled && !user ? (
                      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                        {premiumOnly
                          ? 'Sign in to use ATS Checker with a Pro subscription.'
                          : `Sign in to use ATS Checker. Free accounts can run it up to ${effectivePremiumSettings.freeDailyToolLimit} times per day.`}
                      </div>
                    ) : hasUnlimitedAccess ? (
                      <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                        Pro members have unlimited ATS checks.
                      </div>
                    ) : null}

                    {/* CV Upload */}
                    <div>
                      <label className="block text-sm font-semibold text-foreground mb-2">
                        CV Source
                      </label>
                      <div className="mb-4 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSourceMode('upload')
                            setError('')
                            setAnalyzedCvText('')
                            setAnalyzed(false)
                            setResult(null)
                            setAnalysisResult(null)
                          }}
                          className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                            sourceMode === 'upload'
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-foreground hover:bg-secondary'
                          }`}
                        >
                          Upload CV
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSourceMode('saved')
                            setError('')
                            setAnalyzedCvText('')
                            setAnalyzed(false)
                            setResult(null)
                            setAnalysisResult(null)
                          }}
                          className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                            sourceMode === 'saved'
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-foreground hover:bg-secondary'
                          }`}
                        >
                          Saved CV
                        </button>
                      </div>

                      {sourceMode === 'upload' ? (
                        <div className="border-2 border-dashed border-border rounded-lg p-4 text-center cursor-pointer hover:bg-secondary transition">
                          <input
                            type="file"
                            accept=".pdf,.docx,.doc"
                            onChange={handleFileUpload}
                            className="hidden"
                            id="cv-upload"
                          />
                          <label htmlFor="cv-upload" className="cursor-pointer">
                            <Upload className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
                            <p className="text-xs font-semibold text-foreground mb-1">
                              {uploadedFile ? uploadedFile.name : 'Upload CV'}
                            </p>
                            <p className="text-xs text-muted-foreground">PDF, DOCX, DOC</p>
                          </label>
                        </div>
                      ) : (
                        <div className="space-y-3 rounded-lg border border-border p-4">
                          {savedCvLoading ? (
                            <p className="text-sm text-muted-foreground">Loading your saved CVs...</p>
                          ) : savedCvOptions.length === 0 ? (
                            <div className="space-y-2 text-sm text-muted-foreground">
                              <p>No saved CV drafts found.</p>
                              <Link href="/cvoptimizer?tab=build" className="font-medium text-primary hover:underline">
                                Create or save a CV first
                              </Link>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {savedCvOptions.map((draft) => (
                                <button
                                  key={draft.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedSavedCvId(draft.id)
                                    setError('')
                                    setAnalyzedCvText('')
                                    setAnalyzed(false)
                                    setResult(null)
                                    setAnalysisResult(null)
                                  }}
                                  className={`w-full rounded-lg border px-3 py-3 text-left transition ${
                                    selectedSavedCvId === draft.id
                                      ? 'border-primary bg-primary/5'
                                      : 'border-border bg-background hover:bg-secondary'
                                  }`}
                                >
                                  <div className="flex items-start gap-3">
                                    <FileStack className="mt-0.5 h-4 w-4 text-muted-foreground" />
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-foreground">{draft.label}</p>
                                      <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{draft.summary}</p>
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Job Description */}
                    <div>
                      <label className="block text-sm font-semibold text-foreground mb-2">
                        Job Description
                      </label>
                      <Textarea
                        placeholder="Paste the job description here..."
                        value={jobDescription}
                        onChange={(e) => {
                          setJobDescription(e.target.value)
                          setError('')
                          setAnalyzed(false)
                          setResult(null)
                        }}
                        className="min-h-48 text-sm"
                      />
                    </div>

                    <div className="rounded-lg bg-primary/10 p-4 text-sm text-foreground">
                      {sourceMode === 'saved'
                        ? 'We analyze your selected saved CV draft against the job description using the current CV analysis backend.'
                        : 'We analyze your uploaded CV against the job description using the current CV analysis backend.'}
                    </div>

                    <Button
                      onClick={handleAnalyze}
                      disabled={
                        (sourceMode === 'upload' && !uploadedFile) ||
                        (sourceMode === 'saved' && !selectedSavedCvId) ||
                        !jobDescription ||
                        isSubmitting
                      }
                      className="w-full"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Checking...
                        </>
                      ) : (
                        'Check ATS Score'
                      )}
                    </Button>

                    {error ? <p className="text-sm text-red-600">{error}</p> : null}
                  </div>
                </Card>

              </div>

              {/* Results Section */}
              <div className="lg:col-span-2 space-y-6">
                {!analyzed ? (
                  <Card className="p-12 text-center">
                    <p className="text-muted-foreground">
                      Upload your CV and paste a job description to check your ATS compatibility score.
                    </p>
                  </Card>
                ) : (
                  <>
                    {sourceMode === 'upload' && uploadedFile ? (
                      <Card className="p-5">
                        <p className="text-sm font-semibold text-foreground">Analyzed CV</p>
                        <p className="mt-1 text-sm text-muted-foreground">{uploadedFile.name}</p>
                      </Card>
                    ) : null}

                    {sourceMode === 'saved' && selectedSavedCvId ? (
                      <Card className="p-5">
                        <p className="text-sm font-semibold text-foreground">Analyzed CV</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {savedCvOptions.find((draft) => draft.id === selectedSavedCvId)?.label || 'Saved CV draft'}
                        </p>
                      </Card>
                    ) : null}

                    <Card className="p-6">
                      <div className="mb-5">
                        <h3 className="font-serif text-2xl font-bold text-foreground">Review Parsed CV</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Some sections may be off. Review before using this result.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-lg border border-amber-500/30 bg-amber-50 p-4">
                          <p className="text-sm font-semibold text-muted-foreground">Parser Confidence</p>
                          <p className="mt-2 font-serif text-3xl font-bold text-amber-700">{parserConfidence}/100</p>
                        </div>
                        <div className="rounded-lg border border-violet-500/30 bg-violet-50 p-4">
                          <p className="text-sm font-semibold text-muted-foreground">Parser Source</p>
                          <p className="mt-2 break-words font-serif text-2xl font-bold text-violet-700">
                            {parserSource ? toDisplayLabel(parserSource) : 'Unknown'}
                          </p>
                        </div>
                      </div>

                      {lowConfidenceSections.length > 0 ? (
                        <div className="mt-5">
                          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                            Low Confidence Sections
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {lowConfidenceSections.map((section) => (
                              <Badge key={section} className="max-w-full whitespace-normal break-words border-amber-200 bg-amber-100 text-left text-amber-800 hover:bg-amber-100">
                                {toDisplayLabel(section)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {parserRecommendations.length > 0 ? (
                        <div className="mt-5">
                          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                            Review Recommendations
                          </p>
                          <ul className="space-y-2 text-sm text-red-700">
                            {parserRecommendations.map((item) => (
                              <li key={item} className="flex gap-2">
                                <span aria-hidden="true">•</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                        <Button asChild>
                          <Link href="/cvoptimizer?tab=build">
                            <FileStack className="mr-2 h-4 w-4" />
                            Open Build CV
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setExtractedTextOpen(true)}
                          disabled={!analyzedCvText.trim()}
                        >
                          <FileText className="mr-2 h-4 w-4" />
                          Show extracted text
                        </Button>
                      </div>
                    </Card>

                    <Card className="p-6">
                      <div className="mb-5">
                        <h3 className="font-serif text-2xl font-bold text-foreground">Score Summary</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{scoreSummary}</p>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {scoreSummaryItems.map((item) => (
                          <div key={item.label} className={`rounded-lg border p-4 ${item.className}`}>
                            <p className="text-sm font-semibold text-muted-foreground">{item.label}</p>
                            <p className="mt-2 font-serif text-3xl font-bold">{item.value}</p>
                          </div>
                        ))}
                      </div>
                    </Card>

                    <Card className="p-6">
                      <div className="mb-5">
                        <h3 className="font-serif text-2xl font-bold text-foreground">Priority Actions</h3>
                        <p className="mt-1 text-sm text-muted-foreground">Start with the highest-value fixes.</p>
                      </div>

                      {displayHighPriorityFixes.length > 0 ? (
                        <div>
                          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                            High Priority Fixes
                          </p>
                          <ul className="space-y-2 text-sm text-red-700">
                            {displayHighPriorityFixes.map((item) => (
                              <li key={item} className="flex gap-2">
                                <span aria-hidden="true">•</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {quickWins.length > 0 ? (
                        <div className="mt-6">
                          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                            Quick Wins
                          </p>
                          <ul className="space-y-2 text-sm text-foreground">
                            {quickWins.map((item) => (
                              <li key={item} className="flex gap-2">
                                <span aria-hidden="true">•</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      <div className="mt-6">
                        <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                          Missing Requirements
                        </p>
                        <div className="flex flex-wrap gap-3">
                          {(missingRequirementBadges.length > 0
                            ? missingRequirementBadges
                            : missingKeywords.map((label) => ({ label, confidence: '' }))
                          ).map((item) => (
                            <div
                              key={`${item.label}-${item.confidence}`}
                              className="flex max-w-full flex-wrap items-center gap-3 rounded-lg border border-border bg-secondary/60 px-4 py-3"
                            >
                              <span className="min-w-0 max-w-full break-words text-sm font-semibold text-foreground">{item.label}</span>
                              {item.confidence ? (
                                <span className="shrink-0 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold uppercase text-red-700">
                                  {item.confidence}
                                </span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    </Card>

                    <Card className="p-6">
                      <div className="mb-4 flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                        <h3 className="font-serif font-bold text-foreground">Keyword Evidence</h3>
                      </div>
                      <div className="grid gap-5 md:grid-cols-2">
                        <div className="min-w-0">
                          <p className="mb-3 text-sm font-semibold text-foreground">Matched</p>
                          <div className="flex flex-wrap gap-2">
                            {matchedKeywords.length > 0 ? (
                              matchedKeywords.map((keyword) => (
                                <Badge key={keyword} className="max-w-full whitespace-normal break-words bg-green-100 text-left text-green-800 hover:bg-green-100">
                                  {keyword}
                                </Badge>
                              ))
                            ) : (
                              <p className="text-sm text-muted-foreground">No direct matched keyword evidence was returned.</p>
                            )}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <p className="mb-3 text-sm font-semibold text-foreground">Missing</p>
                          <div className="flex flex-wrap gap-2">
                            {missingKeywords.length > 0 ? (
                              missingKeywords.map((keyword) => (
                                <Badge key={keyword} className="max-w-full whitespace-normal break-words bg-red-100 text-left text-red-800 hover:bg-red-100">
                                  {keyword}
                                </Badge>
                              ))
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                No strong missing role-specific keywords were identified.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </Card>

                    {/* CTA */}
                    <Card className="p-6 bg-primary/5">
                      <p className="text-sm text-foreground mb-4">
                        Ready to optimize your CV with AI-powered suggestions?
                      </p>
                      <Button asChild className="w-full">
                        <Link href="/cvoptimizer">Go to CV Optimizer</Link>
                      </Button>
                    </Card>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Ad Slot */}
        <section className="bg-muted py-4 border-y border-border">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="ats-results-bottom" />
          </div>
        </section>
      </main>

      <ToolRelatedPosts target="atsChecker" />
      <SiteFAQSection />
      <FooterDynamic />
      <Dialog open={extractedTextOpen} onOpenChange={setExtractedTextOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Extracted CV Text</DialogTitle>
            <DialogDescription>
              This is the CV text sent to the ATS analysis backend for the current result.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh] rounded-lg border bg-secondary/40 p-4">
            <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
              {analyzedCvText || 'No extracted text is available for this result.'}
            </pre>
          </ScrollArea>
        </DialogContent>
      </Dialog>
      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        defaultMode="login"
        title="Sign in to use ATS Checker"
        description={
          premiumOnly
            ? 'Create an account or sign in. ATS Checker requires a Pro subscription.'
            : limitEnabled
            ? `Create an account or sign in to run ATS checks. Free users get ${effectivePremiumSettings.freeDailyToolLimit} uses per day, and Pro members stay unlimited.`
            : 'Create an account or sign in to run ATS Checker.'
        }
        onSuccess={() => {
          setLoginOpen(false)
          setError('')
        }}
      />
    </>
  )
}
