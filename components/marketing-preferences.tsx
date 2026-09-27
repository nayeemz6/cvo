'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { useUserAuth } from '@/lib/user-auth-context'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { chooseMarketingPreference, getMarketingPreference, MARKETING_CONSENT_TEXT, shouldPromptMarketing, type MarketingAction, type MarketingPreference } from '@/lib/marketing'

export function MarketingPreferences({ prompt = false }: { prompt?: boolean }) {
  const { user, loading, registrationInProgress } = useUserAuth()
  const pathname = usePathname()
  const [preference, setPreference] = useState<MarketingPreference | null>(null)
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [hidden, setHidden] = useState(false)
  const [retry, setRetry] = useState(0)
  const operation = useRef<{ action: MarketingAction; id: string } | null>(null)
  const uid = user?.uid
  useEffect(() => {
    if (!uid || loading || registrationInProgress) return
    let cancelled = false
    setPreference(null)
    setError('')
    setHidden(false)
    const timer = setTimeout(async () => {
      try {
        if (prompt) {
          let dismissed: string | null = null
          try { dismissed = localStorage.getItem(`marketing-dismissed:${uid}`) } catch { /* Server preference remains authoritative. */ }
          if (dismissed) {
            setHidden(true)
            await chooseMarketingPreference('dismiss', 'account_prompt', dismissed)
            return
          }
        }
        const data = await getMarketingPreference()
        if (!cancelled) setPreference(data)
      } catch {
        if (!cancelled) setError('Email preferences could not be loaded. Please try again.')
      }
    }, prompt ? 1500 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [uid, loading, registrationInProgress, prompt, retry])

  async function change(action: MarketingAction) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    if (operation.current?.action !== action) operation.current = { action, id: crypto.randomUUID() }
    if (prompt && action === 'dismiss') {
      // Keep dismissal non-blocking even offline; persist it to the server on the next visit.
      try { localStorage.setItem(`marketing-dismissed:${uid}`, operation.current.id) } catch { /* Storage can be disabled. */ }
      setHidden(true)
    }
    try {
      const source = prompt ? (user?.providerData.some(item => item.providerId === 'google.com') ? 'google_prompt' : 'account_prompt') : 'account_settings'
      const data = await chooseMarketingPreference(action, source, operation.current.id)
      setPreference(data)
      operation.current = null
      setChecked(false)
      setMessage(action === 'unsubscribe' ? 'You have unsubscribed. Account and billing emails are unchanged.' : action === 'dismiss' ? 'Preference saved.' : data.deliveryStatus === 'sent' ? 'Check your inbox to confirm. The link expires in 24 hours.' : 'Your request is saved. Confirmation delivery is pending; you are not subscribed yet.')
      if (prompt && action === 'subscribe') toast.success('Your request is saved. Check your inbox to confirm your marketing subscription.')
      if (action === 'dismiss') setHidden(true)
    } catch (cause) {
      if (prompt && action === 'dismiss') toast.message('Prompt dismissed on this device. We will save this preference when the connection is available.')
      setError(cause instanceof Error ? cause.message : 'Unable to save your preference. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!user || pathname.startsWith('/admin') || pathname.startsWith('/email/')) return null
  if (prompt && (hidden || !preference || !shouldPromptMarketing(preference, pathname))) return null
  const id = prompt ? 'marketing-prompt-choice' : 'marketing-settings-choice'
  return (
    <section aria-label="Email Preferences" className={prompt ? 'fixed bottom-4 right-4 z-40 max-h-[80vh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-lg border border-border bg-background p-5 shadow-lg' : 'space-y-4 border-y border-border py-5'}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-serif text-xl font-semibold">Email Preferences</h2>
        {prompt && <Button type="button" size="icon" variant="ghost" aria-label="Dismiss email preference prompt" disabled={busy} onClick={() => void change('dismiss')}><X className="h-4 w-4" /></Button>}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Optional CV tips, product updates and offers, approximately once a week. Account and billing emails are separate.</p>
      {!preference && !error ? <p role="status" className="mt-3 text-sm">Loading preferences...</p> : null}
      {preference && <>
        {!prompt && <p className="mt-3 text-sm">Marketing status: <strong>{({ pending: 'Pending confirmation', active: 'Subscribed', unsubscribed: 'Unsubscribed', suppressed: 'Delivery suppressed', email_changed: 'Email changed - confirmation required', declined: 'Not subscribed', dismissed: 'Not subscribed', not_subscribed: 'Not subscribed' })[preference.status]}</strong></p>}
        {preference.status === 'suppressed' ? <p className="mt-3 text-sm">Marketing emails are stopped for this address. Contact support if you need help.</p> : preference.status === 'active' ? <Button className="mt-3" variant="outline" disabled={busy} onClick={() => void change('unsubscribe')}>Unsubscribe</Button> : preference.status === 'pending' ? <div className="mt-3 space-y-3"><p className="text-sm">Confirm using the link in your email. Verifying your account email does not subscribe you.</p><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void change('resend')}>Resend confirmation</Button><Button variant="outline" disabled={busy} onClick={() => void change('unsubscribe')}>Cancel subscription request</Button></div></div> : <>
          <div className="mt-4 flex items-start gap-3"><Checkbox id={id} checked={checked} onCheckedChange={value => setChecked(value === true)} disabled={busy} className="mt-1 shrink-0" /><Label htmlFor={id} className="text-sm leading-6">{MARKETING_CONSENT_TEXT}</Label></div>
          <div className="mt-3 flex flex-wrap gap-2"><Button disabled={busy || !checked} onClick={() => void change('subscribe')}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Send confirmation</Button>{prompt && <Button variant="ghost" disabled={busy} onClick={() => void change('dismiss')}>No thanks</Button>}</div>
        </>}
      </>}
      <p className="mt-3 text-xs"><Link href="/privacy" className="text-primary underline">Privacy Policy</Link></p>
      {error && <div role="alert" className="mt-3 text-sm text-destructive">{error}{!preference && <Button variant="outline" size="sm" onClick={() => setRetry(value => value + 1)}>Retry</Button>}</div>}
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
    </section>
  )
}
