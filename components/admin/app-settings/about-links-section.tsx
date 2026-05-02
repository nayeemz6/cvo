'use client'

import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, ExternalLink, Loader2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  ABOUT_LINK_FIELDS,
  DEFAULT_ABOUT_LINK_SETTINGS,
  getAdminAboutSettings,
  updateAdminAboutSettings,
} from '@/lib/admin-settings'
import { getErrorMessage } from '@/lib/api-utils'
import {
  aboutLinksSettingsSchema,
  type AboutLinksSettingsInput,
} from '@/lib/schemas'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'

export function AboutLinksSection() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [canSave, setCanSave] = useState(true)

  const form = useForm<AboutLinksSettingsInput>({
    resolver: zodResolver(aboutLinksSettingsSchema),
    defaultValues: DEFAULT_ABOUT_LINK_SETTINGS,
  })

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true)
      setSaveError(null)

      try {
        const result = await getAdminAboutSettings()
        form.reset(result.settings)
        setCanSave(result.canSave)
      } catch (error) {
        const message = getErrorMessage(error) || 'About links could not be loaded.'
        setSaveError(message)
        setCanSave(false)
      } finally {
        setLoading(false)
      }
    }

    void loadSettings()
  }, [form])

  const handleSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    setSaveError(null)

    try {
      const savedSettings = await updateAdminAboutSettings(values)
      form.reset(savedSettings)
      toast.success('About Links saved successfully.')
    } catch (error) {
      const message = getErrorMessage(error) || 'About links could not be saved.'
      setSaveError(message)
    } finally {
      setSaving(false)
    }
  })

  return (
    <Card className="border-border/80">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <ExternalLink className="h-5 w-5 text-primary" />
          About Links
        </CardTitle>
        <CardDescription>
          Manage company identity, support contact details, and legal destination links used by the app.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {ABOUT_LINK_FIELDS.map((field) => (
              <div key={field.key} className="space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {saveError ? (
              <Alert variant="destructive">
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            ) : null}

            {!saveError && !canSave ? (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  The current backend only exposes read access through <code>/api/app/about</code>. Saving is disabled until
                  <code> /api/admin/settings/about </code>
                  is implemented.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              {ABOUT_LINK_FIELDS.map((field) => {
                const error = form.formState.errors[field.key]
                const placeholder =
                  field.type === 'email'
                    ? 'support@example.com'
                    : field.type === 'url'
                    ? 'https://example.com'
                    : 'CVOPTIMIZER'

                return (
                  <div
                    key={field.key}
                    className={field.key === 'company_name' ? 'space-y-2 md:col-span-2' : 'space-y-2'}
                  >
                    <Label htmlFor={field.key}>{field.label}</Label>
                    <Input
                      id={field.key}
                      type={field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : 'text'}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={placeholder}
                      disabled={!canSave}
                      aria-invalid={error ? 'true' : 'false'}
                      {...form.register(field.key)}
                    />
                    {error ? (
                      <p className="text-xs text-destructive">{error.message}</p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </CardContent>

      <CardFooter className="justify-end">
        <Button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={loading || saving || !canSave || !form.formState.isDirty}
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            'Save About Links'
          )}
        </Button>
      </CardFooter>
    </Card>
  )
}
