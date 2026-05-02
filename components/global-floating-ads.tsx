'use client'

import { usePathname } from 'next/navigation'
import { AdSlot } from '@/components/ads/ad-slot'

export function GlobalFloatingAds() {
  const pathname = usePathname()

  if (pathname?.startsWith('/admin')) {
    return null
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-40 hidden xl:block" aria-hidden="true">
      <div className="relative h-full w-full">
        <div className="pointer-events-auto absolute left-2 top-1/2 -translate-y-1/2 2xl:left-4">
          <AdSlot slotName="global-left-float" />
        </div>
        <div className="pointer-events-auto absolute right-2 top-1/2 -translate-y-1/2 2xl:right-4">
          <AdSlot slotName="global-right-float" />
        </div>
      </div>
    </div>
  )
}
