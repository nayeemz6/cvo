import { apiRequest } from '@/lib/api-client'

export const MARKETING_CONSENT_VERSION = '2026-09-25'
export const MARKETING_CONSENT_TEXT = 'Send me weekly CV tips, product updates, and offers from CVOPTIMIZER. I can unsubscribe anytime.'
export type MarketingSource = 'email_signup' | 'google_prompt' | 'account_prompt' | 'account_settings'
export type MarketingAction = 'subscribe' | 'resend' | 'unsubscribe' | 'dismiss' | 'decline'
export type MarketingPreference = {
  status: 'not_subscribed' | 'pending' | 'active' | 'unsubscribed' | 'declined' | 'dismissed' | 'suppressed' | 'email_changed'
  hasChosen: boolean
  email: string
  deliveryStatus?: string
}

export function getMarketingPreference() {
  return apiRequest<MarketingPreference>('/api/marketing/preferences')
}

export function chooseMarketingPreference(action: MarketingAction, source: MarketingSource, operationId = crypto.randomUUID()) {
  return apiRequest<MarketingPreference>('/api/marketing/preferences', {
    method: 'POST', body: { action, source, consentVersion: MARKETING_CONSENT_VERSION, operationId },
  })
}

export function shouldPromptMarketing(preference: MarketingPreference, pathname: string) {
  return !preference.hasChosen && preference.status === 'not_subscribed' &&
    !pathname.startsWith('/admin') && !pathname.startsWith('/email/') && pathname !== '/profile'
}
