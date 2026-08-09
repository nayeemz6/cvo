import { describe, expect, it } from 'vitest'

import { DEFAULT_PREMIUM_SETTINGS, mergePremiumSettings, requiresPremiumToolAccess } from '../lib/premium'

describe('premium billing settings', () => {
  it('includes the configured weekly, monthly, and yearly launch prices', () => {
    expect(DEFAULT_PREMIUM_SETTINGS).toMatchObject({
      premiumWeeklyPrice: 0.95,
      premiumMonthlyPrice: 3.95,
      premiumYearlyPrice: 19.95,
      premiumInterval: 'monthly',
      stripeMode: 'live',
      premiumToolsOnly: false,
    })
  })

  it('adds a weekly price when loading legacy settings', () => {
    const settings = mergePremiumSettings({
      premiumPrice: 4.99,
      premiumMonthlyPrice: 4.99,
      premiumYearlyPrice: 29.94,
    })

    expect(settings.premiumWeeklyPrice).toBe(0.95)
    expect(settings.premiumMonthlyPrice).toBe(4.99)
    expect(settings.premiumYearlyPrice).toBe(29.94)
  })

  it('keeps legacy settings on free-limit mode unless Pro-only tools are explicitly enabled', () => {
    const settings = mergePremiumSettings({ premiumEnabled: true })

    expect(settings.premiumToolsOnly).toBe(false)
  })

  it('requires Pro only when both Premium and Pro-only tools are enabled', () => {
    const settings = mergePremiumSettings({ premiumEnabled: true, premiumToolsOnly: true })

    expect(requiresPremiumToolAccess(settings, false, 'cvOptimizer')).toBe(true)
    expect(requiresPremiumToolAccess(settings, true, 'cvOptimizer')).toBe(false)
    expect(requiresPremiumToolAccess({ ...settings, premiumEnabled: false }, false, 'cvOptimizer')).toBe(false)
  })

  it('allows an individual tool to return to its free-limit settings', () => {
    const settings = mergePremiumSettings({
      premiumEnabled: true,
      premiumToolsOnly: true,
      atsCheckerPremiumOnly: false,
    })

    expect(requiresPremiumToolAccess(settings, false, 'cvOptimizer')).toBe(true)
    expect(requiresPremiumToolAccess(settings, false, 'atsChecker')).toBe(false)
  })
})
