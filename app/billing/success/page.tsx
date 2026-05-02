'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Loader2 } from 'lucide-react'

import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { queueNotification } from '@/lib/notifications'
import { usePremium } from '@/lib/premium-context'
import { useUserAuth } from '@/lib/user-auth-context'

export default function BillingSuccessPage() {
  const { isLoading, isPremiumUser, refreshPremiumSettings } = usePremium()
  const { user, profile } = useUserAuth()
  const [syncTimedOut, setSyncTimedOut] = useState(false)
  const [notificationQueued, setNotificationQueued] = useState(false)

  useEffect(() => {
    let active = true
    const timeoutId = window.setTimeout(() => {
      if (active) {
        setSyncTimedOut(true)
      }
    }, 15000)

    const pollId = window.setInterval(() => {
      void refreshPremiumSettings()
    }, 3000)

    return () => {
      active = false
      window.clearTimeout(timeoutId)
      window.clearInterval(pollId)
    }
  }, [refreshPremiumSettings])

  useEffect(() => {
    if (isLoading || !isPremiumUser || !user || !profile || notificationQueued) {
      return
    }

    const pendingInterval =
      typeof window !== 'undefined' ? window.sessionStorage.getItem('pendingPremiumCheckoutInterval') : null
    const notificationKey = [
      'premium-started',
      user.uid,
      profile.premiumExpiry ? String(profile.premiumExpiry) : '',
      profile.premiumSince ? String(profile.premiumSince) : '',
      profile.premiumInterval || pendingInterval || '',
    ].join(':')

    if (typeof window !== 'undefined' && window.localStorage.getItem(notificationKey) === '1') {
      setNotificationQueued(true)
      window.sessionStorage.removeItem('pendingPremiumCheckoutInterval')
      return
    }

    let active = true

    void (async () => {
      await queueNotification({
        userId: user.uid,
        email: user.email || profile.email || '',
        type: 'premium_started',
        title: 'Premium activated',
        message: 'Your premium access is active now and ready to use.',
        preferences: profile.notificationPreferences,
        metadata: {
          interval: profile.premiumInterval || pendingInterval,
          premiumExpiry: profile.premiumExpiry ?? null,
          subscriptionStatus: profile.subscriptionStatus ?? null,
        },
      })

      if (!active) {
        return
      }

      if (typeof window !== 'undefined') {
        window.localStorage.setItem(notificationKey, '1')
        window.sessionStorage.removeItem('pendingPremiumCheckoutInterval')
      }

      setNotificationQueued(true)
    })()

    return () => {
      active = false
    }
  }, [isLoading, isPremiumUser, notificationQueued, profile, user])

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-14">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
                Billing Success
              </p>
              <h1 className="mt-4 font-serif text-4xl font-bold text-foreground sm:text-5xl">
                {isPremiumUser ? 'Premium is active now' : 'Your payment was received'}
              </h1>
              <p className="mt-4 text-lg text-muted-foreground">
                {isPremiumUser
                  ? 'Your account has premium access. You can continue using the premium features immediately.'
                  : syncTimedOut
                  ? 'Payment succeeded, but premium activation is still syncing. This usually resolves shortly.'
                  : 'We are confirming the payment and syncing premium access to your account.'}
              </p>
            </div>
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <Card className="p-8 text-center">
              <div
                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                  isPremiumUser ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                }`}
              >
                {isPremiumUser ? <CheckCircle2 className="h-7 w-7" /> : <Loader2 className="h-7 w-7 animate-spin" />}
              </div>

              <div className="space-y-3">
                <h2 className="text-2xl font-semibold text-foreground">
                  {isPremiumUser ? 'Activation complete' : 'Waiting for account sync'}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {isPremiumUser
                    ? 'You can go to your profile or return to the homepage.'
                    : 'If the status has not updated yet, refresh the page or check your profile again in a moment.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button type="button" onClick={() => void refreshPremiumSettings()} disabled={isLoading}>
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Refreshing...
                    </>
                  ) : (
                    'Refresh Status'
                  )}
                </Button>
                <Button asChild variant="outline">
                  <Link href="/profile">Open Profile</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">Back Home</Link>
                </Button>
              </div>
            </Card>
          </div>
        </section>
      </main>

      <FooterDynamic />
    </>
  )
}
