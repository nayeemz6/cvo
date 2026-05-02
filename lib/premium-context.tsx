'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'

import { PremiumDialog } from '@/components/premium/premium-dialog'
import { useUserAuth } from '@/lib/user-auth-context'
import {
  DEFAULT_PREMIUM_SETTINGS,
  hasPremiumAccess,
  mergePremiumSettings,
  normalizeCategoryId,
  type PremiumSettings,
} from '@/lib/premium'
import { getPremiumSettings } from '@/lib/services/premium-service'

interface PremiumContextType {
  premiumEnabled: boolean
  isPremiumUser: boolean
  premiumSettings: PremiumSettings
  isLoading: boolean
  canAccessCategory: (categoryId: string) => boolean
  shouldShowAds: () => boolean
  refreshPremiumSettings: () => Promise<void>
  isPremiumDialogOpen: boolean
  openPremiumDialog: () => void
  closePremiumDialog: () => void
}

const PremiumContext = createContext<PremiumContextType | undefined>(undefined)

export function PremiumProvider({ children }: { children: React.ReactNode }) {
  const { profile, loading: authLoading } = useUserAuth()
  const [premiumSettings, setPremiumSettings] = useState<PremiumSettings>(DEFAULT_PREMIUM_SETTINGS)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [isPremiumDialogOpen, setIsPremiumDialogOpen] = useState(false)

  const fetchSettings = async () => {
    try {
      const settings = await getPremiumSettings()
      setPremiumSettings(mergePremiumSettings(settings))
    } catch (error) {
      console.error('Error fetching premium settings:', error)
      setPremiumSettings(DEFAULT_PREMIUM_SETTINGS)
    } finally {
      setSettingsLoading(false)
    }
  }

  useEffect(() => {
    void fetchSettings()
  }, [])

  const value = useMemo<PremiumContextType>(() => {
    const isLoading = authLoading || settingsLoading
    const premiumEnabled = premiumSettings.premiumEnabled ?? false
    const isPremiumUser = hasPremiumAccess(profile)

    const canAccessCategory = (categoryId: string) => {
      if (!premiumEnabled) return true

      const normalizedCategory = normalizeCategoryId(categoryId)
      const isPremiumCategory = premiumSettings.premiumCategories.includes(normalizedCategory)

      if (!isPremiumCategory) return true

      return isPremiumUser
    }

    const shouldShowAds = () => {
      if (isLoading) return false
      if (!premiumSettings.adsEnabled) return false
      if (premiumEnabled && premiumSettings.premiumUsersAdFree && isPremiumUser) return false
      return true
    }

    return {
      premiumEnabled,
      isPremiumUser,
      premiumSettings,
      isLoading,
      canAccessCategory,
      shouldShowAds,
      refreshPremiumSettings: fetchSettings,
      isPremiumDialogOpen,
      openPremiumDialog: () => setIsPremiumDialogOpen(true),
      closePremiumDialog: () => setIsPremiumDialogOpen(false),
    }
  }, [authLoading, settingsLoading, isPremiumDialogOpen, premiumSettings, profile])

  return (
    <PremiumContext.Provider value={value}>
      {children}
      <PremiumDialog
        open={isPremiumDialogOpen}
        onOpenChange={setIsPremiumDialogOpen}
        premiumEnabled={value.premiumEnabled}
        premiumSettings={value.premiumSettings}
        isPremiumUser={value.isPremiumUser}
      />
    </PremiumContext.Provider>
  )
}

export function usePremium() {
  const context = useContext(PremiumContext)

  if (!context) {
    throw new Error('usePremium must be used within a PremiumProvider')
  }

  return context
}
