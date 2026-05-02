'use client'

import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { AdSlot } from '@/components/ads/ad-slot'
import { LoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { useEffect, useState } from 'react'
import { Upload, CheckCircle2, AlertCircle, BarChart3, Gauge, Loader2, Target, FileStack } from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { usePremium } from '@/lib/premium-context'
import { normalizeWebToolErrorMessage } from '@/lib/web-error-messages'
import { getLastBuildCvId } from '@/lib/build-cv-cache'
import { getBuildCv, listBuildCvs } from '@/lib/services/build-cv-service'
import { analyzeAtsCompatibility, extractCvText, extractCvTextContent, type ATSAnalysisResult, type ATSResponse } from '@/lib/services/cv-service'
import { consumeToolUsage, getToolUsageStatus } from '@/lib/tool-usage'
import { useUserAuth } from '@/lib/user-auth-context'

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

  if (!normalized) return false
  if (normalized.length < 4) return false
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
      return normalized.length >= 12 && !IRRELEVANT_MISSING_KEYWORDS.has(normalized)
    })
  )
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

function readStringArray(value: unknown) {
  return (Array.isArray(value) ? value : [])
    .map((item) => readString(item))
    .filter(Boolean)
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
      bullets: readStringArray(entry.final_bullets || entry.ai_generated_bullets || entry.responsibilities_raw || entry.bullets),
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
      description: pickFirstString(entry.description_final, entry.description_ai, entry.description_raw, entry.description) || undefined,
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
  const { isPremiumUser, openPremiumDialog, premiumEnabled, premiumSettings } = usePremium()
  const limitEnabled = premiumSettings.atsCheckerDailyLimitEnabled
  const hasUnlimitedAccess = premiumEnabled && isPremiumUser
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

  useEffect(() => {
    const syncUsageStatus = async () => {
      const nextStatus = await getToolUsageStatus({
        tool: 'atsChecker',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings,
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
      const usageResult = await consumeToolUsage({
        tool: 'atsChecker',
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
              ? `You have reached your ${usageResult.status.limit} free ATS Checker runs for today. Upgrade to Pro for unlimited access.`
              : `You have used all ${usageResult.status.limit} free ATS Checker runs for today. Please come back tomorrow.`

        setError(limitMessage)
        toast.error(
          usageResult.status.limit === null
            ? 'Daily usage is currently unavailable.'
            : premiumEnabled
              ? `You have reached your ${usageResult.status.limit} free ATS Checker runs for today. Upgrade to Pro for unlimited access.`
              : `You have used all ${usageResult.status.limit} free ATS Checker runs for today. Please come back tomorrow.`
        )

        if (premiumEnabled) {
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
  const nextStepSuggestion = suggestions[0]?.trim() || ''
  const nextStepTitle = nextStepSuggestion
    ? 'Top recommendation'
    : missingKeywords.length > 0
      ? `Add ${missingKeywords[0]}`
      : 'Review your CV wording'
  const nextStepBody = nextStepSuggestion
    ? nextStepSuggestion
    : missingKeywords.length > 0
      ? `Prioritize ${missingKeywords[0]} and other missing keywords to improve your ATS match.`
      : 'Your backend response did not include a specific suggestion, so review the missing keywords and score breakdown for the best next move.'
  const scoreBreakdown = [
    { label: 'Keywords Match', value: Math.round(result?.keyword_match_percentage ?? 0), color: 'bg-primary' },
    { label: 'Match Score', value: atsScore, color: 'bg-accent' },
    { label: 'Coverage', value: Math.max(0, Math.min(100, Math.round(((matchedKeywords.length / Math.max(1, matchedKeywords.length + missingKeywords.length)) * 100)))), color: 'bg-foreground' },
  ]

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600'
    if (score >= 60) return 'text-yellow-600'
    return 'text-red-600'
  }

  const getScoreBg = (score: number) => {
    if (score >= 80) return 'bg-green-100'
    if (score >= 60) return 'bg-yellow-100'
    return 'bg-red-100'
  }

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
                        {usageStatus.reached
                          ? `You have used all ${usageStatus.limit} free ATS Checker runs for today.`
                          : `${usageStatus.remaining} of ${usageStatus.limit} free ATS Checker runs left today.`}
                      </div>
                    ) : limitEnabled && !user ? (
                      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                        Sign in to use ATS Checker. Free accounts can run it up to {premiumSettings.freeDailyToolLimit} times per day.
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
                      disabled={!uploadedFile || !jobDescription || isSubmitting}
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
                    {/* ATS Score Card */}
                    <Card className="overflow-hidden border-primary/20">
                      <div className="grid gap-0 md:grid-cols-[1.2fr_0.8fr]">
                        <div className={`p-8 ${getScoreBg(atsScore)}`}>
                          <div className="mb-6 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                            <Gauge className="h-4 w-4" />
                            Your ATS Score
                          </div>
                          <div className={`mb-2 font-serif text-6xl font-bold ${getScoreColor(atsScore)}`}>
                            {atsScore}%
                          </div>
                          <p className="mb-6 max-w-md text-sm text-foreground">
                            {atsScore >= 80
                              ? 'Excellent! Your CV should pass most ATS systems.'
                              : atsScore >= 60
                                ? 'Good, but there\'s room for improvement.'
                                : 'Your CV may struggle with ATS systems. Consider optimizing.'}
                          </p>
                          <Progress value={atsScore} className="mb-3" />
                          <div className="text-xs text-muted-foreground">
                            Strong match overall, with the biggest opportunity in the missing keywords listed below.
                          </div>
                        </div>

                        <div className="bg-card p-8">
                          <div className="mb-5 flex items-center gap-2 text-sm font-semibold text-foreground">
                            <BarChart3 className="h-4 w-4 text-accent" />
                            Breakdown
                          </div>
                          <div className="space-y-5">
                            {scoreBreakdown.map((item) => (
                              <div key={item.label} className="space-y-2">
                                <div className="flex items-center justify-between text-sm">
                                  <span className="text-muted-foreground">{item.label}</span>
                                  <span className="font-semibold text-foreground">{item.value}%</span>
                                </div>
                                <div className="h-2 rounded-full bg-muted overflow-hidden">
                                  <div className={`h-full rounded-full ${item.color}`} style={{ width: `${item.value}%` }} />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </Card>

                    <div className="grid gap-4 md:grid-cols-4">
                      <Card className="p-5">
                        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                          <BarChart3 className="h-4 w-4 text-primary" />
                          Keyword Match
                        </div>
                        <div className="text-3xl font-serif font-bold text-primary">{Math.round(result?.keyword_match_percentage ?? 0)}%</div>
                        <p className="mt-1 text-xs text-muted-foreground">How closely your CV language matches the target role.</p>
                      </Card>
                      <Card className="p-5">
                        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                          <CheckCircle2 className="h-4 w-4 text-primary" />
                          Matched
                        </div>
                        <div className="text-3xl font-serif font-bold text-primary">{matchedKeywords.length}</div>
                        <p className="mt-1 text-xs text-muted-foreground">Relevant keywords already found in your CV.</p>
                      </Card>
                      <Card className="p-5">
                        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                          <AlertCircle className="h-4 w-4 text-accent" />
                          Missing
                        </div>
                        <div className="text-3xl font-serif font-bold text-accent">{missingKeywords.length}</div>
                        <p className="mt-1 text-xs text-muted-foreground">Keywords worth adding to improve match quality.</p>
                      </Card>
                      <Card className="p-5">
                        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                          <Target className="h-4 w-4 text-foreground" />
                          Next Step
                        </div>
                        <div className="text-lg font-semibold text-foreground">{nextStepTitle}</div>
                        <p className="mt-1 text-xs text-muted-foreground">{nextStepBody}</p>
                      </Card>
                    </div>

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

                    {/* Matched Keywords */}
                    <Card className="p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <CheckCircle2 className="w-5 h-5 text-green-600" />
                        <h3 className="font-serif font-bold text-foreground">Matched Keywords</h3>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {matchedKeywords.map((keyword, idx) => (
                          <Badge key={idx} className="bg-green-100 text-green-800 border-green-200">
                            {keyword}
                          </Badge>
                        ))}
                      </div>

                      <p className="text-xs text-muted-foreground mt-4">
                        {matchedKeywords.length} keywords found in your CV that match the job description.
                      </p>
                    </Card>

                    {/* Missing Keywords */}
                    <Card className="p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <AlertCircle className="w-5 h-5 text-red-600" />
                        <h3 className="font-serif font-bold text-foreground">Missing Keywords</h3>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {missingKeywords.map((keyword, idx) => (
                          <Badge key={idx} className="bg-red-100 text-red-800 border-red-200">
                            {keyword}
                          </Badge>
                        ))}
                      </div>

                      <p className="text-xs text-muted-foreground mt-4">
                        {missingKeywords.length > 0
                          ? 'Consider adding these keywords to improve your ATS compatibility.'
                          : 'No strong missing role-specific keywords were identified after filtering out generic job-posting terms.'}
                      </p>
                    </Card>

                    {/* Suggestions */}
                    <Card className="p-6">
                      <h3 className="font-serif font-bold text-foreground mb-4">Recommendations</h3>

                      <ul className="space-y-3">
                        {suggestions.map((suggestion, idx) => (
                          <li key={idx} className="flex items-start gap-3">
                            <div className="w-5 h-5 rounded-full bg-primary/20 text-primary flex items-center justify-center flex-shrink-0 mt-0.5">
                              <span className="text-xs font-bold">{idx + 1}</span>
                            </div>
                            <span className="text-sm text-foreground">{suggestion}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>

                    {analysisResult?.match_report ? (
                      <Card className="p-6">
                        <h3 className="font-serif font-bold text-foreground mb-4">Backend Match Details</h3>
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="rounded-lg border border-border p-4">
                            <p className="text-sm font-semibold text-foreground">Content Strength</p>
                            <p className="mt-2 text-3xl font-serif font-bold text-foreground">
                              {Math.round(Number(analysisResult.match_report.content_strength_score || 0))}
                            </p>
                          </div>
                          <div className="rounded-lg border border-border p-4">
                            <p className="text-sm font-semibold text-foreground">ATS Estimate</p>
                            <p className="mt-2 text-3xl font-serif font-bold text-foreground">
                              {Math.round(Number(analysisResult.match_report.ATS_score_estimate || analysisResult.ats.score || 0))}
                            </p>
                          </div>
                        </div>
                      </Card>
                    ) : null}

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

      <SiteFAQSection />
      <FooterDynamic />
      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        defaultMode="login"
        title="Sign in to use ATS Checker"
        description={
          limitEnabled
            ? `Create an account or sign in to run ATS checks. Free users get ${premiumSettings.freeDailyToolLimit} uses per day, and Pro members stay unlimited.`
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
