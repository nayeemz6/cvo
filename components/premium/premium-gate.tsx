'use client'

import { Lock } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { usePremium } from '@/lib/premium-context'
import { isPremiumCategory } from '@/lib/premium'
import { useUserAuth } from '@/lib/user-auth-context'

interface PremiumGateProps {
  categoryId?: string | null
  isPremium?: boolean | null
  children: React.ReactNode
  showPreview?: boolean
}

export function PremiumGate({ categoryId, isPremium, children, showPreview = true }: PremiumGateProps) {
  const { user } = useUserAuth()
  const { canAccessCategory, premiumEnabled, premiumSettings, isLoading, openPremiumDialog } = usePremium()

  if (isLoading) {
    return <>{children}</>
  }

  const shouldTreatAsPremium = categoryId ? (isPremium ?? isPremiumCategory(categoryId, premiumSettings)) : false

  if (!categoryId || !premiumEnabled || !shouldTreatAsPremium || canAccessCategory(categoryId)) {
    return <>{children}</>
  }

  return (
    <div className="relative overflow-hidden rounded-lg">
      {showPreview ? (
        <div className="pointer-events-none select-none blur-sm opacity-40">{children}</div>
      ) : null}

      <div className="absolute inset-0 flex items-center justify-center rounded-lg border-2 border-dashed border-green-300 bg-white/85 p-6 text-center backdrop-blur-sm">
        <div className="max-w-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
            <Lock className="h-8 w-8 text-green-700" />
          </div>
          <h3 className="mb-2 font-serif text-xl font-bold">Premium Category</h3>
          <p className="mb-4 text-sm text-muted-foreground">
            Upgrade to {premiumSettings.premiumName} to access this exclusive job category and browse ad-free.
          </p>
          <Button className="mb-2 w-full" onClick={openPremiumDialog}>
            Unlock Premium Access
          </Button>
          {!user ? (
            <Button variant="outline" className="w-full text-sm" onClick={openPremiumDialog}>
              Sign in if you already have premium
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
