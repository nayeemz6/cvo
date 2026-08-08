'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Crown, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { LoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { createPremiumCheckout } from '@/lib/services/premium-service'
import { ApiError, getErrorMessage } from '@/lib/api-utils'
import type { PremiumInterval, PremiumSettings } from '@/lib/premium'
import { useUserAuth } from '@/lib/user-auth-context'

interface PremiumDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  premiumEnabled: boolean
  premiumSettings: PremiumSettings
  isPremiumUser: boolean
}

export function PremiumDialog({
  open,
  onOpenChange,
  premiumEnabled,
  premiumSettings,
  isPremiumUser,
}: PremiumDialogProps) {
  const { user, profile } = useUserAuth()
  const [submitting, setSubmitting] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [selectedInterval, setSelectedInterval] = useState<PremiumInterval>(premiumSettings.premiumInterval)

  useEffect(() => {
    if (open) {
      setSelectedInterval(premiumSettings.premiumInterval)
    }
  }, [open, premiumSettings.premiumInterval])

  const selectedPrice =
    selectedInterval === 'weekly'
      ? premiumSettings.premiumWeeklyPrice
      : selectedInterval === 'yearly'
        ? premiumSettings.premiumYearlyPrice
        : premiumSettings.premiumMonthlyPrice

  const displayPrice = useMemo(
    () =>
      new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency: premiumSettings.premiumCurrency,
        minimumFractionDigits: 2,
      }).format(selectedPrice),
    [premiumSettings.premiumCurrency, selectedPrice]
  )

  const getCheckoutErrorMessage = (error: unknown) => {
    const appearsOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false

    if (appearsOffline) {
      return 'You appear to be offline. Reconnect to the internet and try starting premium again.'
    }

    if (error instanceof ApiError && error.status === 0) {
      return 'Your connection was interrupted while starting premium. Check your internet connection and try again.'
    }

    if (error instanceof ApiError && error.status === 502) {
      return 'Premium checkout could not reach the backend service. Check that the API server is online and try again.'
    }

    if (error instanceof ApiError && error.status >= 500) {
      const backendMessage = getErrorMessage(error)

      if (backendMessage && backendMessage !== 'Internal Server Error') {
        return backendMessage
      }

      return 'Premium checkout failed on the backend. Check the checkout service logs and try again.'
    }

    return getErrorMessage(error) || 'Unable to start premium checkout right now.'
  }

  const activatePremium = async () => {
    if (!user) {
      setLoginOpen(true)
      return
    }

    setSubmitting(true)

    try {
      const checkout = await createPremiumCheckout({
        uid: user.uid,
        email: user.email || profile?.email || '',
        interval: selectedInterval,
        currency: premiumSettings.premiumCurrency,
      })

      if (!checkout.checkout_url) {
        throw new Error('The backend did not return a checkout URL.')
      }

      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('pendingPremiumCheckoutInterval', selectedInterval)
      }

      window.location.assign(checkout.checkout_url)
    } catch (error) {
      console.error('Error creating premium checkout:', error)
      toast.error(getCheckoutErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Dialog open={open && premiumEnabled} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Crown className="h-5 w-5" />
            </div>
            <DialogTitle className="text-center font-serif text-2xl">
              Unlock {premiumSettings.premiumName}
            </DialogTitle>
            <DialogDescription className="text-center">
              {premiumSettings.premiumDescription}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl border bg-muted/30 p-5 text-center">
            <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-background p-1 sm:gap-2">
              <button
                type="button"
                className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${
                  selectedInterval === 'weekly'
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-muted'
                }`}
                onClick={() => setSelectedInterval('weekly')}
              >
                Weekly
              </button>
              <button
                type="button"
                className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${
                  selectedInterval === 'monthly'
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-muted'
                }`}
                onClick={() => setSelectedInterval('monthly')}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${
                  selectedInterval === 'yearly'
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-muted'
                }`}
                onClick={() => setSelectedInterval('yearly')}
              >
                <span className="block">Yearly</span>
                <span className="mt-1 block rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 sm:px-2 sm:text-[11px]">
                  Save {premiumSettings.premiumYearlyDiscountPercentage}%
                </span>
              </button>
            </div>
            <p className="font-serif text-4xl font-bold text-foreground">{displayPrice}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              per {selectedInterval === 'weekly' ? 'week' : selectedInterval === 'yearly' ? 'year' : 'month'}
            </p>
          </div>

          <div className="space-y-3">
            {premiumSettings.premiumFeatures.map((feature) => (
              <div key={feature} className="flex items-start gap-3 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-primary" />
                <span className="text-foreground">{feature}</span>
              </div>
            ))}
          </div>

          {isPremiumUser ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-900">
              Your premium access is already active.
            </div>
          ) : null}

          <Button className="w-full" size="lg" onClick={activatePremium} disabled={submitting || isPremiumUser}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {user ? 'Start Premium Now' : 'Sign In to Start Premium'}
          </Button>
        </DialogContent>
      </Dialog>

      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        defaultMode="signup"
        title="Sign in to activate premium"
        description="Create an account or sign in first, then you can activate premium instantly."
        onSuccess={() => setLoginOpen(false)}
      />
    </>
  )
}
