import { describe, expect, it } from 'vitest'

import { DEFAULT_PREMIUM_SETTINGS, mergePremiumSettings } from '../lib/premium'

describe('premium billing settings', () => {
  it('includes the configured weekly, monthly, and yearly launch prices', () => {
    expect(DEFAULT_PREMIUM_SETTINGS).toMatchObject({
      premiumWeeklyPrice: 0.95,
      premiumMonthlyPrice: 3.95,
      premiumYearlyPrice: 19.95,
      premiumInterval: 'monthly',
      stripeMode: 'live',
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
})
