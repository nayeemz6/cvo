'use client'

import Link from 'next/link'

import { usePremium } from '@/lib/premium-context'
import { isPremiumCategory, normalizeCategoryId } from '@/lib/premium'

interface PremiumJobLinkCardProps {
  title: string
  company: string
  slug: string
  category?: string
  isPremium?: boolean | null
  subtitle?: string
}

export function PremiumJobLinkCard({
  title,
  company,
  slug,
  category,
  isPremium,
  subtitle,
}: PremiumJobLinkCardProps) {
  const { canAccessCategory, openPremiumDialog, premiumEnabled, premiumSettings } = usePremium()

  const categoryId = normalizeCategoryId(category)
  const isLockedPremiumJob =
    Boolean(categoryId) &&
    premiumEnabled &&
    (isPremium ?? isPremiumCategory(categoryId, premiumSettings)) &&
    !canAccessCategory(categoryId)

  if (isLockedPremiumJob) {
    return (
      <button
        type="button"
        onClick={openPremiumDialog}
        className="block w-full rounded-lg p-3 text-left transition hover:bg-secondary"
      >
        <p className="font-semibold text-foreground text-sm">{title}</p>
        <p className="text-xs text-muted-foreground mt-1">{subtitle || company}</p>
      </button>
    )
  }

  return (
    <Link href={`/jobs/${slug}`} className="block rounded-lg p-3 transition hover:bg-secondary">
      <p className="font-semibold text-foreground text-sm">{title}</p>
      <p className="text-xs text-muted-foreground mt-1">{subtitle || company}</p>
    </Link>
  )
}
