'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, FileText, Loader2, Upload, Wand2 } from 'lucide-react'
import { toast } from 'sonner'

import { LoginDialog } from '@/components/auth/login-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { getErrorMessage } from '@/lib/api-utils'
import { getLastBuildCvId } from '@/lib/build-cv-cache'
import { usePremium } from '@/lib/premium-context'
import { getBuildCv, listBuildCvs } from '@/lib/services/build-cv-service'
import {
  downloadCoverLetterPdf,
  generateCoverLetter,
  getCoverLetterPreviewHtml,
  type CoverLetterResponse,
} from '@/lib/services/cover-letter-service'
import { extractCvText, getOptimizeHistory } from '@/lib/services/cv-service'
import { checkToolUsageAllowance, getToolUsageStatus, recordSuccessfulToolUsage } from '@/lib/tool-usage'
import { useUserAuth } from '@/lib/user-auth-context'

type CoverLetterTone = 'formal' | 'confident' | 'concise'
type CoverLetterLength = 'short' | 'standard' | 'detailed'
type CoverLetterSourceType = 'optimized' | 'build' | 'upload'

interface CoverLetterWorkspaceProps {
  onRequestBuildCv: () => void
}

interface SavedBuildCvSource {
  id: string
  label: string
  summary: string
  cvText: string
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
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

function stringifyStructuredContent(value: unknown) {
  const lines: string[] = []
  flattenToLines(value, lines)
  return lines.join('\n').trim()
}

function normalizeSavedDraftIds(value: unknown) {
  const candidates =
    Array.isArray(value)
      ? value
      : value && typeof value === 'object'
        ? [
            ...(Array.isArray((value as { items?: unknown[] }).items) ? (value as { items: unknown[] }).items : []),
            ...(Array.isArray((value as { results?: unknown[] }).results) ? (value as { results: unknown[] }).results : []),
            ...(Array.isArray((value as { build_cvs?: unknown[] }).build_cvs) ? (value as { build_cvs: unknown[] }).build_cvs : []),
            ...(Array.isArray((value as { cvs?: unknown[] }).cvs) ? (value as { cvs: unknown[] }).cvs : []),
          ]
        : []

  return candidates
    .map((item) => {
      const record = readRecord(item)
      return record ? readString(record.id) || readString(record.cv_id) : ''
    })
    .filter(Boolean)
}

function normalizeSavedBuildCvSource(cvId: string, value: unknown): SavedBuildCvSource {
  const record = readRecord(value) || {}
  const personalInfo = readRecord(record.personal_info) || {}
  const target = readRecord(record.target) || {}
  const workExperience = Array.isArray(record.work_experience) ? record.work_experience.map((item) => readRecord(item)).filter(Boolean) : []
  const education = Array.isArray(record.education) ? record.education.map((item) => readRecord(item)).filter(Boolean) : []
  const projects = Array.isArray(record.projects) ? record.projects.map((item) => readRecord(item)).filter(Boolean) : []
  const skills = readRecord(record.skills) || {}

  const summary =
    readString(target.summary_final) ||
    readString(target.summary_ai) ||
    readString(target.summary_raw) ||
    readString(target.summary) ||
    'Your latest saved CV is available to use for this letter.'

  const cvText = [
    [readString(personalInfo.full_name), readString(personalInfo.email), readString(personalInfo.phone), readString(personalInfo.location)]
      .filter(Boolean)
      .join(' | '),
    summary,
    ...workExperience.map((entry) =>
      [readString(entry?.role), readString(entry?.company), ...(Array.isArray(entry?.bullets) ? (entry?.bullets as unknown[]).map((bullet) => readString(bullet)).filter(Boolean) : [])]
        .filter(Boolean)
        .join(' | ')
    ),
    ...education.map((entry) =>
      [readString(entry?.degree), readString(entry?.field), readString(entry?.institution)].filter(Boolean).join(' | ')
    ),
    ...projects.map((entry) =>
      [readString(entry?.name), readString(entry?.role), readString(entry?.description)].filter(Boolean).join(' | ')
    ),
    ...((Array.isArray(skills.skills) ? skills.skills : []) as unknown[]).map((item) => readString(item)).filter(Boolean),
  ]
    .filter(Boolean)
    .join('\n')
    .trim()

  return {
    id: cvId,
    label: readString(record.version_name) || readString(target.target_role) || readString(personalInfo.full_name) || 'Saved CV',
    summary,
    cvText,
  }
}

function buildLocalCoverLetterHtml(coverLetter: string, fullName: string) {
  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')

  const paragraphs = coverLetter
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
    .join('')

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Cover Letter Preview</title>
    <style>
      body {
        margin: 0;
        padding: 40px;
        background: #ffffff;
        color: #111827;
        font-family: Georgia, "Times New Roman", serif;
      }
      .sheet {
        max-width: 760px;
        margin: 0 auto;
      }
      h1 {
        margin: 0 0 24px;
        font-size: 28px;
      }
      .meta {
        margin: 0 0 32px;
        color: #4b5563;
        font-size: 14px;
      }
      p {
        margin: 0 0 18px;
        line-height: 1.7;
        font-size: 16px;
      }
    </style>
  </head>
  <body>
    <div class="sheet">
      <h1>Cover Letter</h1>
      <div class="meta">${escapeHtml(fullName || 'CVOPTIMIZER User')}</div>
      ${paragraphs}
    </div>
  </body>
</html>`
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const objectUrl = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(objectUrl)
}

function resolveGeneratedItemId(response: CoverLetterResponse) {
  return readString(response.id)
}

function normalizeCoverLetterErrorMessage(error: unknown) {
  const message = getErrorMessage(error)
  const normalized = message.toLowerCase()

  if (normalized.includes('point')) {
    return 'Cover letter generation is not available on the web app right now.'
  }

  return message
}

export function CoverLetterWorkspace({ onRequestBuildCv }: CoverLetterWorkspaceProps) {
  const { user, profile } = useUserAuth()
  const { isPremiumUser, openPremiumDialog, premiumEnabled, premiumSettings } = usePremium()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [optimizedCvText, setOptimizedCvText] = useState('')
  const [optimizedSummary, setOptimizedSummary] = useState('')
  const [optimizedLoading, setOptimizedLoading] = useState(true)
  const [savedBuildSource, setSavedBuildSource] = useState<SavedBuildCvSource | null>(null)
  const [buildSourceLoading, setBuildSourceLoading] = useState(true)
  const [uploadedCvText, setUploadedCvText] = useState('')
  const [uploadedFileName, setUploadedFileName] = useState('')
  const [selectedSource, setSelectedSource] = useState<CoverLetterSourceType>('upload')
  const [jobDescription, setJobDescription] = useState('')
  const [tone, setTone] = useState<CoverLetterTone>('formal')
  const [length, setLength] = useState<CoverLetterLength>('standard')
  const [generateLoading, setGenerateLoading] = useState(false)
  const [downloadLoading, setDownloadLoading] = useState(false)
  const [error, setError] = useState('')
  const [coverLetterText, setCoverLetterText] = useState('')
  const [previewHtml, setPreviewHtml] = useState('')
  const [historyItemId, setHistoryItemId] = useState('')
  const [usageStatus, setUsageStatus] = useState<Awaited<ReturnType<typeof getToolUsageStatus>> | null>(null)

  const fullName = useMemo(
    () => [readString(profile?.firstName), readString(profile?.lastName)].filter(Boolean).join(' ') || readString(profile?.displayName),
    [profile]
  )

  const activeCvText =
    selectedSource === 'upload'
      ? uploadedCvText
      : selectedSource === 'build'
        ? savedBuildSource?.cvText || ''
        : optimizedCvText
  const hasOptimizedSource = optimizedCvText.length > 0
  const hasBuildSource = Boolean(savedBuildSource?.cvText)
  const hasUploadSource = uploadedCvText.length > 0
  const premiumOnly = premiumEnabled && premiumSettings.premiumToolsOnly && premiumSettings.coverLetterPremiumOnly
  const limitEnabled = premiumOnly || premiumSettings.coverLetterDailyLimitEnabled
  const hasUnlimitedAccess = premiumEnabled && isPremiumUser

  useEffect(() => {
    if (profile?.defaultCoverLetterTone) {
      setTone(profile.defaultCoverLetterTone)
    }
  }, [profile?.defaultCoverLetterTone])

  useEffect(() => {
    const syncUsageStatus = async () => {
      const nextStatus = await getToolUsageStatus({
        tool: 'coverLetter',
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

    const loadSavedBuildSource = async () => {
      if (!user) {
        setSavedBuildSource(null)
        setBuildSourceLoading(false)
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

        let details: unknown = null
        let resolvedDraftId = ''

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
          setSavedBuildSource(details && resolvedDraftId ? normalizeSavedBuildCvSource(resolvedDraftId, details) : null)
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

    const loadOptimizedSource = async () => {
      setOptimizedLoading(true)

      try {
        const history = await getOptimizeHistory()
        const record = readRecord(history) || {}
        const finalStructuredCv =
          readRecord(record.final_structured_cv) ||
          readRecord(record.optimized_cv) ||
          readRecord(record.final_cv) ||
          null
        const finalRenderText =
          readString(record.final_render_text) ||
          readString(record.optimized_cv_text) ||
          readString(record.final_cv_text)
        const nextText = finalRenderText || stringifyStructuredContent(finalStructuredCv)

        if (active) {
          setOptimizedCvText(nextText)
          setOptimizedSummary(nextText ? nextText.slice(0, 240) : '')
        }
      } catch {
        if (active) {
          setOptimizedCvText('')
          setOptimizedSummary('')
        }
      } finally {
        if (active) {
          setOptimizedLoading(false)
        }
      }
    }

    void loadOptimizedSource()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (selectedSource === 'optimized' && !hasOptimizedSource) {
      if (hasBuildSource) {
        setSelectedSource('build')
      } else {
        setSelectedSource(hasUploadSource ? 'upload' : 'upload')
      }
      return
    }

    if (selectedSource === 'build' && !hasBuildSource && !buildSourceLoading) {
      setSelectedSource(hasOptimizedSource ? 'optimized' : 'upload')
      return
    }

    if (selectedSource === 'upload' && !hasUploadSource) {
      if (hasBuildSource) {
        setSelectedSource('build')
        return
      }

      if (hasOptimizedSource) {
        setSelectedSource('optimized')
      }
    }
  }, [buildSourceLoading, hasBuildSource, hasOptimizedSource, hasUploadSource, selectedSource])

  const handleUploadClick = () => {
    fileInputRef.current?.click()
  }

  const handleUploadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]

    if (!file) {
      return
    }

    setError('')

    try {
      const extracted = await extractCvText(file)
      const extractedText =
        readString(readRecord(extracted)?.text) ||
        readString(readRecord(extracted)?.raw_text) ||
        readString(readRecord(extracted)?.extracted_text) ||
        readString(readRecord(extracted)?.cv_text) ||
        readString(extracted)

      if (!extractedText) {
        throw new Error('The uploaded CV could not be converted into text.')
      }

      setUploadedCvText(extractedText)
      setUploadedFileName(file.name)
      setSelectedSource('upload')
      toast.success('CV file uploaded and extracted successfully.')
    } catch (uploadError) {
      setError(normalizeCoverLetterErrorMessage(uploadError))
    } finally {
      event.target.value = ''
    }
  }

  const handleGenerateCoverLetter = async () => {
    if (!user) {
      setLoginOpen(true)
      return
    }

    if (!activeCvText.trim()) {
      setError('Select a CV source or upload a CV file before generating the cover letter.')
      return
    }

    if (!jobDescription.trim()) {
      setError('Paste the job description before generating the cover letter.')
      return
    }

    setGenerateLoading(true)
    setError('')

    try {
      const usageResult = await checkToolUsageAllowance({
        tool: 'coverLetter',
        userId: user?.uid,
        isPremiumUser,
        premiumSettings,
      })

      setUsageStatus(usageResult.status)

      if (!usageResult.allowed) {
        const limitMessage =
          usageResult.status.premiumRequired
            ? 'Cover Letter requires a Pro subscription.'
            : usageResult.status.limit === null
            ? 'Cover letter generation is currently unavailable.'
            : `You have reached your ${usageResult.status.limit} free cover letter generations for today.`

        setError(limitMessage)

        toast.error(
          usageResult.status.premiumRequired
            ? 'Cover Letter requires a Pro subscription.'
            : usageResult.status.limit === null
            ? 'Cover letter generation is currently unavailable.'
            : premiumEnabled
              ? `You have reached your ${usageResult.status.limit} free cover letter generations for today. Upgrade to Pro for unlimited access.`
              : `You have used all ${usageResult.status.limit} free cover letter generations for today. Please come back tomorrow.`
        )

        if (premiumEnabled) {
          openPremiumDialog()
        }

        return
      }

      const response = await generateCoverLetter({
        cvText: activeCvText,
        jobDescription,
        tone,
        length,
        fullName: fullName || undefined,
      })

      const generatedText = readString(response.cover_letter)

      if (!generatedText) {
        throw new Error('The backend returned an empty cover letter.')
      }

      try {
        const nextUsageStatus = await recordSuccessfulToolUsage({
          tool: 'coverLetter',
          userId: user.uid,
          isPremiumUser,
          premiumSettings,
          status: usageResult.status,
        })
        setUsageStatus(nextUsageStatus)
      } catch (usageError) {
        console.error('Unable to record successful Cover Letter usage:', usageError)
      }

      setCoverLetterText(generatedText)

      const nextHistoryItemId = resolveGeneratedItemId(response)
      setHistoryItemId(nextHistoryItemId)

      if (nextHistoryItemId) {
        try {
          const html = await getCoverLetterPreviewHtml(nextHistoryItemId)
          setPreviewHtml(html)
        } catch {
          setPreviewHtml(buildLocalCoverLetterHtml(generatedText, fullName))
        }
      } else {
        setPreviewHtml(buildLocalCoverLetterHtml(generatedText, fullName))
      }

      toast.success('Cover letter generated.')
    } catch (generationError) {
      setError(normalizeCoverLetterErrorMessage(generationError))
    } finally {
      setGenerateLoading(false)
    }
  }

  const handleDownload = async () => {
    if (!coverLetterText.trim()) {
      return
    }

    setDownloadLoading(true)

    try {
      if (historyItemId) {
        const result = await downloadCoverLetterPdf(historyItemId)

        if (result.mode === 'url') {
          window.open(result.url, '_blank', 'noopener,noreferrer')
        } else {
          triggerBrowserDownload(result.blob, result.filename)
        }
      } else {
        const html = previewHtml || buildLocalCoverLetterHtml(coverLetterText, fullName)
        triggerBrowserDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), 'cover-letter.html')
      }
    } catch (downloadError) {
      setError(normalizeCoverLetterErrorMessage(downloadError))
    } finally {
      setDownloadLoading(false)
    }
  }

  return (
    <div className="space-y-8">
      <Card className="border-border/70 bg-background p-8 shadow-sm">
        <div className="flex flex-col gap-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">Cover Letter</p>
            <h2 className="font-serif text-4xl font-bold leading-tight text-foreground">
              Create a cover letter from your CV and the job description.
            </h2>
            <p className="max-w-2xl text-base text-muted-foreground">
              Pick a CV source, paste the job description, choose the tone, and generate a cover letter you can preview as HTML and download.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-8 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          <Card className="border-border/70 bg-background p-6">
            <div className="space-y-5">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-foreground">CV Source</h3>
                <p className="mt-1 text-sm text-muted-foreground">Choose which CV to use for this letter.</p>
              </div>

              <div className="grid gap-4">
                {hasOptimizedSource || optimizedLoading ? (
                  <button
                    type="button"
                    onClick={() => hasOptimizedSource && setSelectedSource('optimized')}
                    disabled={!hasOptimizedSource || optimizedLoading}
                    className={`rounded-2xl border p-5 text-left transition ${
                      selectedSource === 'optimized' && hasOptimizedSource
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-background hover:bg-muted/30'
                    } ${!hasOptimizedSource ? 'cursor-default opacity-70' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-2">
                        <p className="text-xl font-semibold text-foreground">Saved optimized CV</p>
                        <p className="text-sm text-muted-foreground">
                          {optimizedLoading
                            ? 'Loading your saved optimized CV...'
                            : optimizedSummary}
                        </p>
                      </div>
                      {selectedSource === 'optimized' && hasOptimizedSource ? <Badge>Selected</Badge> : null}
                    </div>
                  </button>
                ) : null}

                {hasBuildSource ? (
                  <button
                    type="button"
                    onClick={() => setSelectedSource('build')}
                    className={`rounded-2xl border p-5 text-left transition ${
                      selectedSource === 'build'
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-background hover:bg-muted/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-2">
                        <p className="text-xl font-semibold text-foreground">Saved CV</p>
                        <p className="text-sm text-muted-foreground">{savedBuildSource?.summary || savedBuildSource?.label}</p>
                      </div>
                      {selectedSource === 'build' ? <Badge>Selected</Badge> : null}
                    </div>
                  </button>
                ) : buildSourceLoading ? (
                  <div className="rounded-2xl border border-border bg-background p-5 text-sm text-muted-foreground">
                    Loading your saved CV...
                  </div>
                ) : (
                  <div className="rounded-2xl border border-border bg-background p-5">
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xl font-semibold text-foreground">Complete your CV first</p>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">
                          Finish your CV first. Add personal info, experience, education, and skills.
                        </p>
                      </div>
                      <Button type="button" className="w-full" onClick={onRequestBuildCv}>
                        Edit CV
                      </Button>
                    </div>
                  </div>
                )}

                <div className={`rounded-2xl border p-5 transition ${selectedSource === 'upload' ? 'border-primary bg-primary/5' : 'border-border bg-background'}`}>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xl font-semibold text-foreground">Upload a CV</p>
                        <p className="mt-2 text-sm text-muted-foreground">
                          Upload a PDF or DOCX. We will use that CV for this letter only.
                        </p>
                      </div>
                      <Badge variant="outline">Optional</Badge>
                    </div>
                    {uploadedFileName ? (
                      <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-foreground">
                        Uploaded file: {uploadedFileName}
                      </div>
                    ) : null}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="hidden"
                      onChange={handleUploadFile}
                    />
                    <Button type="button" className="w-full" variant="outline" onClick={handleUploadClick}>
                      <Upload className="h-4 w-4" />
                      Upload CV File
                    </Button>
                    {hasUploadSource ? (
                      <Button type="button" variant={selectedSource === 'upload' ? 'default' : 'secondary'} className="w-full" onClick={() => setSelectedSource('upload')}>
                        Use Uploaded CV
                      </Button>
                    ) : null}
                  </div>
                </div>

                {!hasOptimizedSource && !hasBuildSource && !hasUploadSource && !optimizedLoading && !buildSourceLoading ? (
                  <p className="text-sm text-muted-foreground">
                    Saved sources will appear here once you complete a Build CV draft or save an optimized CV.
                  </p>
                ) : null}
              </div>
            </div>
          </Card>

          <Card className="border-border/70 bg-background p-6">
            <div className="space-y-5">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-foreground">Job Description</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Paste the job description, then choose the tone and length before generating the letter.
                </p>
              </div>

              {limitEnabled && user && usageStatus?.limited && !hasUnlimitedAccess ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  {usageStatus.premiumRequired
                    ? 'Cover Letter requires a Pro subscription.'
                    : usageStatus.reached
                    ? `You have used all ${usageStatus.limit} free Cover Letter runs for today.`
                    : `${usageStatus.remaining} of ${usageStatus.limit} free Cover Letter runs left today.`}
                </div>
              ) : limitEnabled && !user ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                  {premiumOnly
                    ? 'Sign in to use Cover Letter with a Pro subscription.'
                    : `Sign in to use Cover Letter. Free accounts can generate up to ${premiumSettings.freeDailyToolLimit} cover letters per day.`}
                </div>
              ) : hasUnlimitedAccess ? (
                <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                  Pro members have unlimited cover letter generations.
                </div>
              ) : null}

              <div className="space-y-2">
                <label htmlFor="cover-letter-job-description" className="text-sm font-medium text-foreground">
                  Paste job description
                </label>
                <Textarea
                  id="cover-letter-job-description"
                  value={jobDescription}
                  onChange={(event) => setJobDescription(event.target.value)}
                  placeholder="Paste the full job description here..."
                  className="min-h-48"
                />
              </div>

              <div className="space-y-3">
                <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Tone</p>
                <ToggleGroup type="single" value={tone} onValueChange={(value) => value && setTone(value as CoverLetterTone)} className="flex flex-wrap justify-start gap-3">
                  <ToggleGroupItem value="formal" variant="outline" className="rounded-full border px-5">Formal</ToggleGroupItem>
                  <ToggleGroupItem value="confident" variant="outline" className="rounded-full border px-5">Confident</ToggleGroupItem>
                  <ToggleGroupItem value="concise" variant="outline" className="rounded-full border px-5">Concise</ToggleGroupItem>
                </ToggleGroup>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Length</p>
                <ToggleGroup type="single" value={length} onValueChange={(value) => value && setLength(value as CoverLetterLength)} className="flex flex-wrap justify-start gap-3">
                  <ToggleGroupItem value="short" variant="outline" className="rounded-full border px-5">Short</ToggleGroupItem>
                  <ToggleGroupItem value="standard" variant="outline" className="rounded-full border px-5">Standard</ToggleGroupItem>
                  <ToggleGroupItem value="detailed" variant="outline" className="rounded-full border px-5">Detailed</ToggleGroupItem>
                </ToggleGroup>
              </div>

              {error ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {error}
                </div>
              ) : null}

              <Button type="button" size="lg" className="w-full" onClick={handleGenerateCoverLetter} disabled={generateLoading}>
                {generateLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wand2 className="mr-2 h-4 w-4" />}
                Generate Cover Letter
              </Button>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-border/70 bg-background p-6">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">Output Preview</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Review the generated cover letter as HTML before downloading.</p>
                </div>
                {coverLetterText ? (
                  <Badge className="gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ready
                  </Badge>
                ) : null}
              </div>

              {previewHtml ? (
                <div className="overflow-hidden rounded-2xl border border-border bg-white">
                  <iframe title="Cover letter preview" srcDoc={previewHtml} className="min-h-[44rem] w-full bg-white" />
                </div>
              ) : (
                <div className="flex min-h-[32rem] items-center justify-center rounded-2xl border border-dashed border-border bg-muted/20 p-8 text-center">
                  <div className="space-y-3">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <FileText className="h-6 w-6" />
                    </div>
                    <p className="text-lg font-medium text-foreground">No cover letter generated yet</p>
                    <p className="max-w-sm text-sm text-muted-foreground">
                      Choose a CV source, paste the job description, and generate the letter to see the HTML preview here.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <Button type="button" onClick={handleDownload} disabled={!coverLetterText || downloadLoading}>
                  {downloadLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                  Download
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        defaultMode="login"
        title="Sign in to use Cover Letter"
        description={
          premiumOnly
            ? 'Create an account or sign in. Cover Letter requires a Pro subscription.'
            : limitEnabled
            ? `Create an account or sign in to generate cover letters. Free users get ${premiumSettings.freeDailyToolLimit} uses per day, and Pro members stay unlimited.`
            : 'Create an account or sign in to generate cover letters from your CV.'
        }
        onSuccess={() => {
          setLoginOpen(false)
          setError('')
        }}
      />
    </div>
  )
}
