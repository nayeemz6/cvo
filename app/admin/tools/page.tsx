'use client'

import { useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore'
import { GripVertical, Plus, Sparkles, Trash2, Wrench } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { db } from '@/lib/firebase'
import {
  DEFAULT_CV_OPTIMIZER_MODE_CONFIG,
  DEFAULT_CV_TEMPLATES,
  getEnabledCvTemplates,
  normalizeCvToolConfig,
  type CvTemplateOption,
} from '@/lib/cv-templates'
import { DEFAULT_PREMIUM_SETTINGS, mergePremiumSettings } from '@/lib/premium'
import {
  cvToolConfigSchema,
  toolAdminSettingsSchema,
  type CvToolConfigInput,
  type CvOptimizerModeConfigInput,
  type ToolAdminSettingsInput,
} from '@/lib/schemas'

const createTemplate = (sortOrder: number): CvTemplateOption => ({
  id: '',
  label: '',
  description: '',
  accessLevel: 'free',
  enabled: true,
  sortOrder,
})

export default function AdminToolsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [templates, setTemplates] = useState<CvTemplateOption[]>(DEFAULT_CV_TEMPLATES)
  const [optimizerModes, setOptimizerModes] = useState<CvOptimizerModeConfigInput>(DEFAULT_CV_OPTIMIZER_MODE_CONFIG)

  const form = useForm<ToolAdminSettingsInput>({
    resolver: zodResolver(toolAdminSettingsSchema),
    defaultValues: {
      cvOptimizerDailyLimitEnabled: DEFAULT_PREMIUM_SETTINGS.cvOptimizerDailyLimitEnabled,
      atsCheckerDailyLimitEnabled: DEFAULT_PREMIUM_SETTINGS.atsCheckerDailyLimitEnabled,
      coverLetterDailyLimitEnabled: DEFAULT_PREMIUM_SETTINGS.coverLetterDailyLimitEnabled,
      freeDailyToolLimit: DEFAULT_PREMIUM_SETTINGS.freeDailyToolLimit,
    },
  })

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true)

      try {
        const [premiumSnap, toolsSnap] = await Promise.all([
          getDoc(doc(db, 'site_config', 'premium_settings')),
          getDoc(doc(db, 'site_config', 'cv_tools')),
        ])

        const premiumSettings = premiumSnap.exists()
          ? mergePremiumSettings(premiumSnap.data() as Partial<ToolAdminSettingsInput>)
          : DEFAULT_PREMIUM_SETTINGS

        form.reset({
          cvOptimizerDailyLimitEnabled: premiumSettings.cvOptimizerDailyLimitEnabled,
          atsCheckerDailyLimitEnabled: premiumSettings.atsCheckerDailyLimitEnabled,
          coverLetterDailyLimitEnabled: premiumSettings.coverLetterDailyLimitEnabled,
          freeDailyToolLimit: premiumSettings.freeDailyToolLimit,
        })

        const nextToolConfig = toolsSnap.exists()
          ? normalizeCvToolConfig(toolsSnap.data())
          : { templates: DEFAULT_CV_TEMPLATES, optimizerModes: DEFAULT_CV_OPTIMIZER_MODE_CONFIG }

        setTemplates(nextToolConfig.templates)
        setOptimizerModes(nextToolConfig.optimizerModes)
      } catch (error) {
        console.error('Error fetching tool settings:', error)
        toast.error('Tool settings could not be loaded.')
        form.reset({
          cvOptimizerDailyLimitEnabled: DEFAULT_PREMIUM_SETTINGS.cvOptimizerDailyLimitEnabled,
          atsCheckerDailyLimitEnabled: DEFAULT_PREMIUM_SETTINGS.atsCheckerDailyLimitEnabled,
          coverLetterDailyLimitEnabled: DEFAULT_PREMIUM_SETTINGS.coverLetterDailyLimitEnabled,
          freeDailyToolLimit: DEFAULT_PREMIUM_SETTINGS.freeDailyToolLimit,
        })
        setTemplates(DEFAULT_CV_TEMPLATES)
        setOptimizerModes(DEFAULT_CV_OPTIMIZER_MODE_CONFIG)
      } finally {
        setLoading(false)
      }
    }

    void fetchData()
  }, [form])

  const enabledTemplates = useMemo(() => getEnabledCvTemplates(templates), [templates])

  const updateTemplate = (index: number, nextValue: Partial<CvTemplateOption>) => {
    setTemplates((current) =>
      current.map((template, templateIndex) =>
        templateIndex === index ? { ...template, ...nextValue } : template
      )
    )
  }

  const moveTemplate = (index: number, direction: -1 | 1) => {
    setTemplates((current) => {
      const nextIndex = index + direction

      if (nextIndex < 0 || nextIndex >= current.length) {
        return current
      }

      const nextTemplates = [...current]
      const [currentItem] = nextTemplates.splice(index, 1)
      nextTemplates.splice(nextIndex, 0, currentItem)

      return nextTemplates.map((template, templateIndex) => ({
        ...template,
        sortOrder: templateIndex,
      }))
    })
  }

  const removeTemplate = (index: number) => {
    setTemplates((current) =>
      current
        .filter((_, templateIndex) => templateIndex !== index)
        .map((template, templateIndex) => ({
          ...template,
          sortOrder: templateIndex,
        }))
    )
  }

  const addTemplate = () => {
    setTemplates((current) => [...current, createTemplate(current.length)])
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)

    try {
      const normalizedTemplates = templates.map((template, index) => ({
        ...template,
        id: template.id.trim(),
        label: template.label.trim(),
        description: template.description?.trim() || '',
        accessLevel: template.accessLevel || 'free',
        sortOrder: index,
      }))

      const parsedTemplates = cvToolConfigSchema.parse({
        templates: normalizedTemplates,
        optimizerModes,
      }) as CvToolConfigInput

      const duplicateTemplateId = (() => {
        const seen = new Set<string>()

        for (const template of parsedTemplates.templates) {
          if (seen.has(template.id)) {
            return template.id
          }

          seen.add(template.id)
        }

        return null
      })()

      if (duplicateTemplateId) {
        throw new Error(`Template ID "${duplicateTemplateId}" is duplicated. Use a unique ID for each template.`)
      }

      const premiumRef = doc(db, 'site_config', 'premium_settings')
      const toolsRef = doc(db, 'site_config', 'cv_tools')
      const premiumSnap = await getDoc(premiumRef)
      const mergedPremiumSettings = mergePremiumSettings(
        premiumSnap.exists() ? (premiumSnap.data() as Partial<ToolAdminSettingsInput>) : undefined
      )

      await Promise.all([
        setDoc(
          premiumRef,
          {
            ...mergedPremiumSettings,
            ...values,
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        ),
        setDoc(
          toolsRef,
          {
            templates: parsedTemplates.templates,
            optimizerModes: parsedTemplates.optimizerModes,
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        ),
      ])

      setTemplates(parsedTemplates.templates)
      setOptimizerModes(parsedTemplates.optimizerModes)
      toast.success('Tool settings saved successfully.')
    } catch (error) {
      console.error('Error saving tool settings:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to save tool settings.')
    } finally {
      setSaving(false)
    }
  })

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-72 animate-pulse rounded bg-muted" />
        {[...Array(3)].map((_, index) => (
          <div key={index} className="h-56 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-foreground">Tools</h1>
        <p className="text-muted-foreground">
          Manage CV Optimizer and ATS usage limits, and control which Build CV templates are available across the site.
        </p>
      </div>

      <Card className="space-y-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold text-foreground">
              <Wrench className="h-5 w-5 text-primary" />
              Tool Usage Controls
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Keep CV Optimizer and ATS Checker settings in one place. Premium users still remain unlimited.
            </p>
          </div>
          <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
            <p className="font-medium text-foreground">Daily free limit</p>
            <p className="mt-1 text-2xl font-bold text-primary">{form.watch('freeDailyToolLimit')}</p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="freeDailyToolLimit">Daily free limit</Label>
            <Input
              id="freeDailyToolLimit"
              type="number"
              min="1"
              max="50"
              {...form.register('freeDailyToolLimit', { valueAsNumber: true })}
            />
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium text-foreground">Limit CV Optimizer for free users</p>
            <p className="text-sm text-muted-foreground">
              Guests and free users can only run the optimizer a limited number of times per day.
            </p>
            <p className="mt-2 text-sm text-amber-700">
              {form.watch('cvOptimizerDailyLimitEnabled')
                ? `${form.watch('freeDailyToolLimit')} of ${form.watch('freeDailyToolLimit')} free CV Optimizer runs left today.`
                : 'CV Optimizer daily limit banner is disabled.'}
            </p>
          </div>
          <Switch
            checked={form.watch('cvOptimizerDailyLimitEnabled')}
            onCheckedChange={(checked) => form.setValue('cvOptimizerDailyLimitEnabled', checked, { shouldDirty: true })}
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium text-foreground">Limit ATS Checker for free users</p>
            <p className="text-sm text-muted-foreground">
              Guests and free users can only run ATS checks a limited number of times per day.
            </p>
          </div>
          <Switch
            checked={form.watch('atsCheckerDailyLimitEnabled')}
            onCheckedChange={(checked) => form.setValue('atsCheckerDailyLimitEnabled', checked, { shouldDirty: true })}
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium text-foreground">Limit Cover Letter for free users</p>
            <p className="text-sm text-muted-foreground">
              Guests and free users can only generate cover letters a limited number of times per day.
            </p>
          </div>
          <Switch
            checked={form.watch('coverLetterDailyLimitEnabled')}
            onCheckedChange={(checked) => form.setValue('coverLetterDailyLimitEnabled', checked, { shouldDirty: true })}
          />
        </label>

        <div className="rounded-xl border p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="font-medium text-foreground">Advanced CV Optimizer mode</p>
              <p className="text-sm text-muted-foreground">
                Show or hide the current step-by-step optimizer on the web app, and decide whether Advanced mode is free or Pro-only.
              </p>
            </div>

            <div className="grid gap-4 sm:min-w-80 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-xl border p-3 sm:col-span-2">
                <div>
                  <p className="text-sm font-medium text-foreground">Enable advanced mode</p>
                  <p className="text-xs text-muted-foreground">When disabled, users only see General mode in CV Optimizer.</p>
                </div>
                <Switch
                  checked={optimizerModes.advancedEnabled}
                  onCheckedChange={(checked) =>
                    setOptimizerModes((current) => ({ ...current, advancedEnabled: checked }))
                  }
                />
              </label>

              <div className="space-y-2 sm:col-span-2">
                <Label>Advanced mode access</Label>
                <Select
                  value={optimizerModes.advancedAccessLevel}
                  onValueChange={(value) =>
                    setOptimizerModes((current) => ({
                      ...current,
                      advancedAccessLevel: value as CvOptimizerModeConfigInput['advancedAccessLevel'],
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose access level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="free">Free</SelectItem>
                    <SelectItem value="pro">Pro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card className="space-y-6 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold text-foreground">
              <Sparkles className="h-5 w-5 text-primary" />
              Build CV Templates
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add new templates here and they will appear in Build CV and Profile without further code changes.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={addTemplate}>
            <Plus className="mr-2 h-4 w-4" />
            Add Template
          </Button>
        </div>

        <div className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          {enabledTemplates.length} template{enabledTemplates.length === 1 ? '' : 's'} currently enabled for users.
          {' '}Free: {enabledTemplates.filter((template) => template.accessLevel === 'free').length}. Pro: {enabledTemplates.filter((template) => template.accessLevel === 'pro').length}.
        </div>

        <div className="space-y-4">
          {templates.map((template, index) => (
            <div key={index} className="rounded-2xl border p-4">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <GripVertical className="h-4 w-4" />
                  <span className="text-sm font-medium">Template {index + 1}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => moveTemplate(index, -1)} disabled={index === 0}>
                    Move Up
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => moveTemplate(index, 1)}
                    disabled={index === templates.length - 1}
                  >
                    Move Down
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => removeTemplate(index)}
                    disabled={templates.length === 1}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Remove
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Template Name</Label>
                  <Input
                    value={template.label}
                    onChange={(event) => updateTemplate(index, { label: event.target.value })}
                    placeholder="Executive"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Template ID</Label>
                  <Input
                    value={template.id}
                    onChange={(event) => updateTemplate(index, { id: event.target.value.toLowerCase().replace(/\s+/g, '-') })}
                    placeholder="executive"
                  />
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_10rem]">
                <div className="space-y-2">
                  <Label>Description</Label>
                  <Textarea
                    value={template.description || ''}
                    onChange={(event) => updateTemplate(index, { description: event.target.value })}
                    placeholder="Best for leadership and senior professional CVs."
                    rows={3}
                  />
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Access</Label>
                    <Select
                      value={template.accessLevel}
                      onValueChange={(value) => updateTemplate(index, { accessLevel: value as CvTemplateOption['accessLevel'] })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose access level" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="free">Free</SelectItem>
                        <SelectItem value="pro">Pro</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Sort Order</Label>
                    <Input
                      type="number"
                      min="0"
                      value={template.sortOrder}
                      onChange={(event) =>
                        updateTemplate(index, {
                          sortOrder: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : index,
                        })
                      }
                    />
                  </div>

                  <label className="flex items-center justify-between rounded-xl border p-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Enabled</p>
                      <p className="text-xs text-muted-foreground">Show this template to users.</p>
                    </div>
                    <Switch
                      checked={template.enabled}
                      onCheckedChange={(checked) => updateTemplate(index, { enabled: checked })}
                    />
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save Tool Settings'}
        </Button>
      </div>
    </form>
  )
}
