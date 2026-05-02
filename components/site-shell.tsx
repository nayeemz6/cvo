'use client'

import { usePathname } from 'next/navigation'
import { AdSlot } from '@/components/ads/ad-slot'

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()

  if (pathname?.startsWith('/admin')) {
    return <>{children}</>
  }

  return (
    <div className="xl:grid xl:grid-cols-[180px_minmax(0,1fr)_180px] xl:gap-4 2xl:grid-cols-[200px_minmax(0,1fr)_200px]">
      <aside className="hidden xl:block">
        <div className="sticky top-24 px-2 pt-6">
          <AdSlot slotName="global-left-float" />
        </div>
      </aside>

      <div className="min-w-0">{children}</div>

      <aside className="hidden xl:block">
        <div className="sticky top-24 px-2 pt-6">
          <AdSlot slotName="global-right-float" />
        </div>
      </aside>
    </div>
  )
}
