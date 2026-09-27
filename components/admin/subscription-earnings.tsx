'use client'

import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { apiRequest } from '@/lib/api-client'
import { Button } from '@/components/ui/button'

type Report = { periods: Record<string, { currency: string; amountMinor: number; payments: number }[]>; updatedAt: string }

export function SubscriptionEarnings() {
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [range, setRange] = useState('30')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let cancelled = false
    setReport(null)
    setError('')
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!user) return
      try {
        const data = await apiRequest<Report>('/api/premium/earnings', { cache: 'no-store' })
        if (!cancelled) setReport(data)
      } catch {
        if (!cancelled) setError('Subscription earnings are unavailable. Check your live Stripe configuration or try again.')
      }
    })
    return () => { cancelled = true; unsubscribe() }
  }, [retry])
  return (
    <section aria-label="Subscription earnings" className="border-y border-border py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-lg font-bold">Subscription earnings <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">Live</span></h2>
        <div role="group" aria-label="Earnings period" className="flex gap-1">
          {['1', '7', '30'].map(value => <Button key={value} size="sm" variant={range === value ? 'default' : 'outline'} aria-pressed={range === value} onClick={() => setRange(value)}>{value === '30' ? '1 month' : `${value} day${value === '1' ? '' : 's'}`}</Button>)}
        </div>
      </div>
      <div className="mt-3" aria-live="polite">
        {error ? <div role="alert"><p className="text-sm text-destructive">{error}</p><Button variant="outline" size="sm" className="mt-2" onClick={() => setRetry(value => value + 1)}>Retry</Button></div> : !report ? <p className="text-sm text-muted-foreground">Loading earnings...</p> : report.periods[range].length ? <div className="flex flex-wrap gap-6">{report.periods[range].map(item => {
          const formatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency: item.currency })
          const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2
          return <div key={item.currency}><p className="text-2xl font-semibold">{formatter.format(item.amountMinor / 10 ** digits)}</p><p className="text-sm text-muted-foreground">{item.payments} paid invoice{item.payments === 1 ? '' : 's'} · {item.currency}</p></div>
        })}</div> : <p className="text-sm text-muted-foreground">No live subscription payments in this period.</p>}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">CVOptimizer payments received before fees and refunds. Rolling periods; refreshed every 5 minutes.</p>
    </section>
  )
}
