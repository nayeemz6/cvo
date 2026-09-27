import { describe, expect, it } from 'vitest'
import { DEFAULT_PREMIUM_SETTINGS } from '../lib/premium'
import { premiumPageSettings } from '../lib/premium-settings-write'

describe('independent admin settings ownership', () => {
  it('does not overwrite newer tool settings with a stale Premium form', () => {
    const latest = { ...DEFAULT_PREMIUM_SETTINGS, premiumToolsOnly: true, freeDailyToolLimit: 5 }
    const saved = { ...latest, ...premiumPageSettings(DEFAULT_PREMIUM_SETTINGS) }
    expect(saved.premiumToolsOnly).toBe(true)
    expect(saved.freeDailyToolLimit).toBe(5)
    expect(premiumPageSettings(DEFAULT_PREMIUM_SETTINGS)).not.toHaveProperty('cvOptimizerPremiumOnly')
  })

  it('keeps all premium pricing and visibility fields editable', () => {
    const values = { ...DEFAULT_PREMIUM_SETTINGS, premiumEnabled: true, premiumMonthlyPrice: 8 }
    expect(premiumPageSettings(values)).toMatchObject({ premiumEnabled: true, premiumMonthlyPrice: 8, premiumPrice: 8 })
  })
})
