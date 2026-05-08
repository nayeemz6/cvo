'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { usePremium } from '@/lib/premium-context'

function normalizePremiumReturnStatus(searchParams: URLSearchParams) {
  const rawStatus =
    searchParams.get('status') ||
    searchParams.get('checkout') ||
    searchParams.get('result') ||
    searchParams.get('session_status') ||
    ''

  const normalized = rawStatus.trim().toLowerCase()

  if (['success', 'completed', 'paid'].includes(normalized)) {
    return 'success'
  }

  if (['cancel', 'cancelled', 'canceled'].includes(normalized)) {
    return 'cancel'
  }

  return ''
}

function PremiumPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const {
    isLoading,
    premiumEnabled,
    isPremiumUser,
    openPremiumDialog,
    refreshPremiumSettings,
  } = usePremium()
  const [syncTimedOut, setSyncTimedOut] = useState(false)
  const returnStatus = useMemo(() => normalizePremiumReturnStatus(searchParams), [searchParams])

  useEffect(() => {
    if (returnStatus !== 'success') {
      return
    }

    let active = true
    const timeoutId = window.setTimeout(() => {
      if (active) {
        setSyncTimedOut(true)
      }
    }, 15000)

    const poll = window.setInterval(() => {
      void refreshPremiumSettings()
    }, 3000)

    return () => {
      active = false
      window.clearTimeout(timeoutId)
      window.clearInterval(poll)
    }
  }, [refreshPremiumSettings, returnStatus])

  useEffect(() => {
    if (isLoading) {
      return
    }

    if (!returnStatus) {
      if (premiumEnabled) {
        openPremiumDialog()
      }
      router.replace('/')
      return
    }

    if (returnStatus === 'cancel') {
      toast.message('Premium checkout was cancelled.')
      if (premiumEnabled) {
        openPremiumDialog()
      }
      router.replace('/')
      return
    }

    if (returnStatus === 'success' && isPremiumUser) {
      toast.success('Premium payment completed. Your account is now active.')
      router.replace('/profile')
    }
  }, [isLoading, isPremiumUser, openPremiumDialog, premiumEnabled, returnStatus, router])

  useEffect(() => {
    if (returnStatus === 'success' && syncTimedOut && !isPremiumUser) {
      toast.message('Payment received. Premium activation may take a few more moments to sync.')
      router.replace('/profile')
    }
  }, [isPremiumUser, returnStatus, router, syncTimedOut])

  if (!returnStatus) {
    return null
  }

  if (returnStatus === 'cancel') {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-12">
        <Card className="w-full space-y-4 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-700">
            <XCircle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-bold text-foreground">Checkout Cancelled</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your premium purchase was not completed. You can try again whenever you are ready.
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <Button type="button" onClick={() => router.push('/')}>
              Back Home
            </Button>
            <Button type="button" variant="outline" onClick={() => openPremiumDialog()}>
              Try Again
            </Button>
          </div>
        </Card>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-12">
      <Card className="w-full space-y-4 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          {isPremiumUser ? <CheckCircle2 className="h-6 w-6" /> : <Loader2 className="h-6 w-6 animate-spin" />}
        </div>
        <div>
          <h1 className="font-serif text-2xl font-bold text-foreground">
            {isPremiumUser ? 'Premium Activated' : 'Confirming Your Payment'}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {isPremiumUser
              ? 'Your subscription is active now. You can continue with premium features right away.'
              : 'We are waiting for the payment confirmation to sync with your account.'}
          </p>
        </div>
        <div className="flex justify-center gap-3">
          <Button type="button" onClick={() => router.push('/profile')}>
            Go to Profile
          </Button>
          {!isPremiumUser ? (
            <Button type="button" variant="outline" onClick={() => void refreshPremiumSettings()}>
              Refresh Status
            </Button>
          ) : null}
        </div>
      </Card>
    </main>
  )
}

export default function PremiumPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-12">
          <Card className="w-full space-y-4 p-8 text-center">
            <div className="mx-auto h-12 w-12 animate-pulse rounded-full bg-muted" />
            <div className="space-y-3">
              <div className="mx-auto h-8 w-64 animate-pulse rounded bg-muted" />
              <div className="mx-auto h-5 w-full max-w-md animate-pulse rounded bg-muted" />
            </div>
          </Card>
        </main>
      }
    >
      <PremiumPageContent />
    </Suspense>
  )
}
