'use client'

import { Crown } from 'lucide-react'

import { usePremium } from '@/lib/premium-context'
import { isPremiumCategory } from '@/lib/premium'

export function PremiumBadge({ categoryId, isPremium }: { categoryId?: string | null; isPremium?: boolean | null }) {
  const { premiumEnabled, canAccessCategory, premiumSettings } = usePremium()

  if (!categoryId || !premiumEnabled) return null
  const shouldTreatAsPremium = isPremium ?? isPremiumCategory(categoryId, premiumSettings)
  if (!shouldTreatAsPremium) return null
  if (canAccessCategory(categoryId)) return null

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-yellow-300 bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">
      <Crown className="h-3 w-3" />
      Pro
    </span>
  )
}
