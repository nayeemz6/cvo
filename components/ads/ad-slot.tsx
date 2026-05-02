'use client'

import { useEffect, useRef, useState } from 'react'
import { usePremium } from '@/lib/premium-context'

interface AdSlotProps {
  slotName: string
  className?: string
}

type AdDimensions = { w: number; h: number }

const sizeMap: Record<string, { w: number; h: number }> = {
  '728x90': { w: 728, h: 90 },
  '336x280': { w: 336, h: 280 },
  '300x250': { w: 300, h: 250 },
  '160x600': { w: 160, h: 600 },
  '970x90': { w: 970, h: 90 },
  '250x250': { w: 250, h: 250 },
}

function getAdDimensions(size: string | undefined, adCode: string | undefined): AdDimensions {
  const configured = size ? sizeMap[size] : undefined
  const styleWidthMatch = adCode?.match(/width\s*:\s*(\d+)px/i)
  const styleHeightMatch = adCode?.match(/height\s*:\s*(\d+)px/i)
  const attrWidthMatch = adCode?.match(/\bwidth=["']?(\d+)["']?/i)
  const attrHeightMatch = adCode?.match(/\bheight=["']?(\d+)["']?/i)

  const parsedWidth = Number(styleWidthMatch?.[1] || attrWidthMatch?.[1] || 0)
  const parsedHeight = Number(styleHeightMatch?.[1] || attrHeightMatch?.[1] || 0)

  return {
    w: parsedWidth > 0 ? parsedWidth : configured?.w ?? 300,
    h: parsedHeight > 0 ? parsedHeight : configured?.h ?? 250,
  }
}

export function AdSlot({ slotName, className }: AdSlotProps) {
  const { shouldShowAds, isLoading: premiumLoading } = usePremium()
  const adContainerRef = useRef<HTMLDivElement | null>(null)
  const [adData, setAdData] = useState<{
    active: boolean
    adCode: string
    size: string
  } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (premiumLoading) {
      setLoading(true)
      setAdData(null)
      return
    }

    if (!shouldShowAds()) {
      setLoading(false)
      setAdData(null)
      return
    }

    if (!slotName) {
      setLoading(false)
      return
    }

    const fetchAd = async () => {
      try {
        const response = await fetch(`/api/public/ads?slot=${encodeURIComponent(slotName)}`, {
          cache: 'no-store',
        })

        if (!response.ok) {
          throw new Error(`Failed to load ad config: ${response.status}`)
        }

        const data = (await response.json()) as {
          active: boolean
          adCode: string
          size: string
        } | null

        setAdData(data)
      } catch (error) {
        console.error(`Error fetching ad ${slotName}:`, error)
      } finally {
        setLoading(false)
      }
    }
    fetchAd()
  }, [premiumLoading, shouldShowAds, slotName])

  useEffect(() => {
    if (!adData?.active || !adData.adCode || !adContainerRef.current) return

    const container = adContainerRef.current
    container.innerHTML = adData.adCode

    // Recreate injected scripts so ad network snippets execute after mount.
    const scripts = container.querySelectorAll('script')
    scripts.forEach((script) => {
      const replacement = document.createElement('script')

      Array.from(script.attributes).forEach((attribute) => {
        replacement.setAttribute(attribute.name, attribute.value)
      })

      replacement.text = script.text
      script.parentNode?.replaceChild(replacement, script)
    })

    return () => {
      container.innerHTML = ''
    }
  }, [adData])

  if (premiumLoading || loading || !adData) return null
  if (!adData.active) return null

  const dims = getAdDimensions(adData.size, adData.adCode)

  if (!adData.adCode) return null

  return (
    <div
      className={`ad-slot-shell mx-auto w-full ${className || ''}`}
      style={{ maxWidth: dims.w, minHeight: dims.h }}
      data-ad-size={adData.size}
      aria-label="Advertisement"
    >
      <div
        ref={adContainerRef}
        className="ad-slot-content flex w-full justify-center"
        style={{ minHeight: dims.h }}
        data-slot-name={slotName}
        data-ad-size={adData.size}
      />
    </div>
  )
}
