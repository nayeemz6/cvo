import { apiRequest } from '@/lib/api-client'
import { unwrapEnvelopeData } from '@/lib/api-utils'
import type { PremiumInterval, PremiumSettings } from '@/lib/premium'

const PREMIUM_SETTINGS_PATH = '/api/public/premium-settings'
const PREMIUM_CHECKOUT_PATH = '/api/backend/api/premium/checkout'
const PREMIUM_PORTAL_PATH = '/api/backend/api/premium/portal'
const PREMIUM_CANCEL_PATH = '/api/backend/api/premium/cancel'

export interface PremiumCheckoutRequest {
  uid: string
  email: string
  interval: PremiumInterval
  currency: 'GBP' | 'USD' | 'EUR'
}

export interface PremiumCheckoutResponse {
  checkout_url: string
  subscription_id: string
  customer_id: string
  price_id: string
}

export interface PremiumPortalRequest {
  uid: string
  return_url: string
}

export interface PremiumPortalResponse {
  url: string
}

export interface PremiumCancellationRequest {
  uid: string
}

export interface PremiumCancellationResponse {
  success?: boolean
  subscription_id?: string | null
  cancel_at_period_end?: boolean
  current_period_end?: string | null
  status?: string | null
}

export async function getPremiumSettings() {
  return apiRequest<PremiumSettings>(PREMIUM_SETTINGS_PATH, {
    auth: false,
  })
}

export async function createPremiumCheckout(payload: PremiumCheckoutRequest) {
  return apiRequest<PremiumCheckoutResponse>(PREMIUM_CHECKOUT_PATH, {
    method: 'POST',
    body: payload,
  })
}

export async function createPremiumPortalSession(payload: PremiumPortalRequest) {
  const response = await apiRequest<PremiumPortalResponse | { data?: PremiumPortalResponse }>(PREMIUM_PORTAL_PATH, {
    method: 'POST',
    body: payload,
  })

  return unwrapEnvelopeData<PremiumPortalResponse>(response)
}

export async function cancelPremiumSubscriptionRequest(payload: PremiumCancellationRequest) {
  const response = await apiRequest<PremiumCancellationResponse | { data?: PremiumCancellationResponse }>(
    PREMIUM_CANCEL_PATH,
    {
      method: 'POST',
      body: payload,
    }
  )

  return unwrapEnvelopeData<PremiumCancellationResponse>(response)
}
