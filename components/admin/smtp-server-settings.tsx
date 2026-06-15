'use client'

import { useEffect, useState } from 'react'
import { Loader2, MailCheck, Server } from 'lucide-react'
import { toast } from 'sonner'

import {
  DEFAULT_CONTACT_SMTP_SETTINGS,
  getContactSmtpSettings,
  sendContactSmtpTest,
  type ContactSmtpSettings,
  updateContactSmtpSettings,
} from '@/lib/contact-smtp-settings'
import { getErrorMessage } from '@/lib/api-utils'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

type FieldKey = keyof Pick<
  ContactSmtpSettings,
  'host' | 'port' | 'username' | 'password' | 'fromEmail' | 'fromName' | 'notificationEmail'
>

const fields: Array<{
  key: FieldKey
  label: string
  type?: 'text' | 'email' | 'number' | 'password'
  helper?: string
}> = [
  { key: 'host', label: 'SMTP Host' },
  { key: 'port', label: 'SMTP Port', type: 'number' },
  { key: 'username', label: 'SMTP Username' },
  {
    key: 'password',
    label: 'SMTP Password',
    type: 'password',
    helper: 'Leave blank to keep the saved password.',
  },
  { key: 'fromEmail', label: 'From Email', type: 'email' },
  { key: 'fromName', label: 'From Name' },
  { key: 'notificationEmail', label: 'Receive Messages At', type: 'email' },
]

export function SmtpServerSettings() {
  const [settings, setSettings] = useState<ContactSmtpSettings>(DEFAULT_CONTACT_SMTP_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')
  const [testEmail, setTestEmail] = useState(DEFAULT_CONTACT_SMTP_SETTINGS.notificationEmail)

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true)
      setError('')

      try {
        const loadedSettings = await getContactSmtpSettings()
        setSettings(loadedSettings)
        setTestEmail(loadedSettings.notificationEmail)
      } catch (loadError) {
        setError(getErrorMessage(loadError) || 'SMTP settings could not be loaded.')
      } finally {
        setLoading(false)
      }
    }

    void loadSettings()
  }, [])

  const updateField = <Key extends keyof ContactSmtpSettings>(key: Key, value: ContactSmtpSettings[Key]) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  const handleSave = async () => {
    setSaving(true)
    setError('')

    try {
      const savedSettings = await updateContactSmtpSettings(settings)
      setSettings(savedSettings)
      toast.success('SMTP server settings saved.')
    } catch (saveError) {
      setError(getErrorMessage(saveError) || 'SMTP settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const handleSendTest = async () => {
    setTesting(true)

    try {
      await sendContactSmtpTest({ to: testEmail.trim() || settings.notificationEmail })
      toast.success('SMTP test email sent.')
    } catch (testError) {
      toast.error(getErrorMessage(testError) || 'SMTP test email could not be sent.')
    } finally {
      setTesting(false)
    }
  }

  return (
    <Card className="border-border/80">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Server className="h-5 w-5 text-primary" />
          Contact SMTP Server
        </CardTitle>
        <CardDescription>
          Send contact form messages to your support mailbox. Defaults are set for Namecheap Private Email.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex items-center justify-between rounded-xl border border-border p-4">
          <div>
            <p className="font-medium text-foreground">Enable contact email notifications</p>
            <p className="text-sm text-muted-foreground">
              Messages will still save in Admin Contact if this is off.
            </p>
          </div>
          <Switch checked={settings.enabled} onCheckedChange={(checked) => updateField('enabled', checked)} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {fields.map((field) => (
            <div key={field.key} className="space-y-2">
              <Label htmlFor={field.key}>{field.label}</Label>
              <Input
                id={field.key}
                type={field.type || 'text'}
                value={settings[field.key] === undefined ? '' : String(settings[field.key])}
                placeholder={
                  field.key === 'password' && settings.hasPassword
                    ? 'Password already saved'
                    : undefined
                }
                onChange={(event) => {
                  const value =
                    field.type === 'number'
                      ? Number(event.target.value)
                      : event.target.value
                  updateField(field.key, value as never)
                }}
                disabled={loading || saving}
              />
              {field.helper ? <p className="text-xs text-muted-foreground">{field.helper}</p> : null}
            </div>
          ))}

          <div className="space-y-2">
            <Label htmlFor="encryption">Encryption</Label>
            <Select
              value={settings.encryption}
              onValueChange={(value) =>
                updateField('encryption', value as ContactSmtpSettings['encryption'])
              }
              disabled={loading || saving}
            >
              <SelectTrigger id="encryption">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ssl">SSL (Namecheap port 465)</SelectItem>
                <SelectItem value="tls">TLS / STARTTLS (port 587)</SelectItem>
                <SelectItem value="none">None</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-border p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="smtp-test-email">Test Email Address</Label>
              <Input
                id="smtp-test-email"
                type="email"
                value={testEmail}
                onChange={(event) => setTestEmail(event.target.value)}
                placeholder="support@cvoptimizer.com"
              />
            </div>
            <Button type="button" variant="outline" onClick={handleSendTest} disabled={loading || testing}>
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
              Send Test
            </Button>
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="button" onClick={handleSave} disabled={loading || saving}>
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              'Save SMTP Server'
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
