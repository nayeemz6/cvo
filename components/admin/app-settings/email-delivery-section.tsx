'use client'

import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Loader2, Mail, Send } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  ADMIN_EMAIL_DELIVERY_SETTINGS_PATH,
  DEFAULT_EMAIL_DELIVERY_SETTINGS,
  EMAIL_DELIVERY_FIELDS,
  getAdminEmailDeliverySettings,
  sendAdminEmailDeliveryTest,
  updateAdminEmailDeliverySettings,
} from '@/lib/admin-settings'
import { getErrorMessage } from '@/lib/api-utils'
import {
  emailDeliverySettingsSchema,
  type EmailDeliverySettingsInput,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'

const EMAIL_TOGGLE_FIELDS: Array<{
  key: keyof Pick<
    EmailDeliverySettingsInput,
    'welcomeEmailEnabled' | 'adminActionEmailsEnabled' | 'jobAlertEmailsEnabled'
  >
  label: string
  description: string
}> = [
  {
    key: 'welcomeEmailEnabled',
    label: 'Welcome emails',
    description: 'Send a welcome email after a user creates an account.',
  },
  {
    key: 'adminActionEmailsEnabled',
    label: 'Admin action emails',
    description: 'Notify users when admins suspend, delete, extend premium, or terminate premium.',
  },
  {
    key: 'jobAlertEmailsEnabled',
    label: 'Job alert emails',
    description: 'Send new job alerts to users who opt in from their profile.',
  },
]

export function EmailDeliverySection() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [canSave, setCanSave] = useState(true)
  const [testEmail, setTestEmail] = useState('')

  const form = useForm<EmailDeliverySettingsInput>({
    resolver: zodResolver(emailDeliverySettingsSchema),
    defaultValues: DEFAULT_EMAIL_DELIVERY_SETTINGS,
  })
  const smtpHost = form.watch('smtpHost')
  const smtpPort = form.watch('smtpPort')
  const smtpEncryption = form.watch('smtpEncryption')
  const isBrevo587Mismatch =
    smtpHost.trim().toLowerCase().includes('smtp-relay.brevo.com') &&
    smtpPort === 587 &&
    smtpEncryption !== 'tls'

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true)
      setSaveError(null)

      try {
        const result = await getAdminEmailDeliverySettings()
        form.reset(result.settings)
        setCanSave(result.canSave)
      } catch (error) {
        setSaveError(getErrorMessage(error) || 'Email delivery settings could not be loaded.')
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
      const savedSettings = await updateAdminEmailDeliverySettings(values)
      form.reset(savedSettings)
      toast.success('Email delivery settings saved successfully.')
    } catch (error) {
      setSaveError(getErrorMessage(error) || 'Email delivery settings could not be saved.')
    } finally {
      setSaving(false)
    }
  })

  const handleSendTest = async () => {
    const targetEmail = testEmail.trim() || form.getValues('fromEmail')

    if (!targetEmail) {
      toast.error('Enter a test email address first.')
      return
    }

    setTesting(true)
    try {
      await sendAdminEmailDeliveryTest({ to: targetEmail })
      toast.success(`Test email queued for ${targetEmail}.`)
    } catch (error) {
      toast.error(getErrorMessage(error) || 'Unable to send test email.')
    } finally {
      setTesting(false)
    }
  }

  return (
    <Card className="border-border/80">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Mail className="h-5 w-5 text-primary" />
          Email Delivery
        </CardTitle>
        <CardDescription>
          Configure the SMTP provider used by the backend. You can start with Brevo now and switch to your VPS mail
          server later without changing frontend code.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {EMAIL_DELIVERY_FIELDS.map((field) => (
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

            {isBrevo587Mismatch ? (
              <Alert variant="destructive">
                <AlertDescription>
                  Brevo SMTP on <code>smtp-relay.brevo.com:587</code> requires <code>TLS / STARTTLS</code>.
                  Change Encryption from <code>SSL</code> to <code>TLS / STARTTLS</code> before saving or sending a
                  test email.
                </AlertDescription>
              </Alert>
            ) : null}

            {!saveError && !canSave ? (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  The frontend is ready, but the backend endpoint is missing. Implement
                  <code> {ADMIN_EMAIL_DELIVERY_SETTINGS_PATH} </code>
                  and the related test endpoint before SMTP settings can be saved securely.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              {EMAIL_DELIVERY_FIELDS.map((field) => {
                const error = form.formState.errors[field.key]

                if (field.key === 'smtpPassword') {
                  return (
                    <div key={field.key} className="space-y-2">
                      <Label htmlFor={field.key}>{field.label}</Label>
                      <Input
                        id={field.key}
                        type="password"
                        placeholder="Leave blank to keep the current backend secret"
                        disabled={!canSave}
                        aria-invalid={error ? 'true' : 'false'}
                        {...form.register(field.key)}
                      />
                      {error ? <p className="text-xs text-destructive">{error.message}</p> : null}
                    </div>
                  )
                }

                return (
                  <div key={field.key} className="space-y-2">
                    <Label htmlFor={field.key}>{field.label}</Label>
                    <Input
                      id={field.key}
                      type={field.type || 'text'}
                      disabled={!canSave}
                      aria-invalid={error ? 'true' : 'false'}
                      {...form.register(field.key, field.type === 'number' ? { valueAsNumber: true } : undefined)}
                    />
                    {error ? <p className="text-xs text-destructive">{error.message}</p> : null}
                  </div>
                )
              })}

              <div className="space-y-2">
                <Label htmlFor="smtpEncryption">Encryption</Label>
                <Select
                  value={form.watch('smtpEncryption')}
                  onValueChange={(value) =>
                    form.setValue('smtpEncryption', value as EmailDeliverySettingsInput['smtpEncryption'], {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                  disabled={!canSave}
                >
                  <SelectTrigger id="smtpEncryption">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tls">TLS / STARTTLS (recommended for 587)</SelectItem>
                    <SelectItem value="ssl">SSL (typically port 465)</SelectItem>
                    <SelectItem value="none">None</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  For Brevo, use <code>smtp-relay.brevo.com</code> with port <code>587</code> and
                  <code> TLS / STARTTLS</code>.
                </p>
                {form.formState.errors.smtpEncryption ? (
                  <p className="text-xs text-destructive">{form.formState.errors.smtpEncryption.message}</p>
                ) : null}
              </div>
            </div>

            <div className="grid gap-4">
              {EMAIL_TOGGLE_FIELDS.map((field) => (
                <div key={field.key} className="flex items-center justify-between rounded-xl border p-4">
                  <div className="pr-4">
                    <p className="font-medium text-foreground">{field.label}</p>
                    <p className="text-sm text-muted-foreground">{field.description}</p>
                  </div>
                  <Switch
                    checked={form.watch(field.key)}
                    onCheckedChange={(checked) =>
                      form.setValue(field.key, checked, { shouldDirty: true, shouldValidate: true })
                    }
                    disabled={!canSave}
                  />
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-dashed border-border p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-2">
                  <Label htmlFor="email-test-address">Test Email Address</Label>
                  <Input
                    id="email-test-address"
                    type="email"
                    value={testEmail}
                    onChange={(event) => setTestEmail(event.target.value)}
                    placeholder="support@cvoptimizer.com"
                    disabled={!canSave}
                  />
                </div>
                <Button type="button" variant="outline" onClick={handleSendTest} disabled={!canSave || testing}>
                  {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Send Test Email
                </Button>
              </div>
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
            'Save Email Delivery'
          )}
        </Button>
      </CardFooter>
    </Card>
  )
}
