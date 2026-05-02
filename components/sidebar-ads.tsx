'use client'

import { AdSlot } from '@/components/ads/ad-slot'

interface SidebarAdsProps {
  position: string
  className?: string
}

export function SidebarAds({ position, className }: SidebarAdsProps) {
  return (
    <div className={`space-y-4 ${className || ''}`}>
      <AdSlot slotName={`${position}-1`} className="flex justify-center" />
      <AdSlot slotName={`${position}-2`} className="flex justify-center" />
    </div>
  )
}
