import type { PremiumSettings } from './premium'

// The Premium page must never write fields owned by the Tools page.
export function premiumPageSettings(values: PremiumSettings) {
  return {
    premiumEnabled: values.premiumEnabled,
    premiumPrice: values.premiumMonthlyPrice,
    premiumWeeklyPrice: values.premiumWeeklyPrice,
    premiumMonthlyPrice: values.premiumMonthlyPrice,
    premiumYearlyPrice: values.premiumYearlyPrice,
    premiumYearlyDiscountPercentage: values.premiumYearlyDiscountPercentage,
    premiumCurrency: values.premiumCurrency,
    premiumInterval: values.premiumInterval,
    stripeMode: values.stripeMode,
    premiumName: values.premiumName,
    premiumDescription: values.premiumDescription,
    premiumFeatures: values.premiumFeatures,
    premiumCategories: values.premiumCategories,
    freeCategories: values.freeCategories,
    adsEnabled: values.adsEnabled,
    premiumUsersAdFree: values.premiumUsersAdFree,
    premiumFaqs: values.premiumFaqs,
  }
}
