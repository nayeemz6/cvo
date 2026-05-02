import { apiRequest } from '@/lib/api-client'
import { unwrapEnvelopeData } from '@/lib/api-utils'

export type ShopItemType = 'points_pack' | 'template_unlock' | 'rewarded_ad_reward'
export type ShopUiGroup = 'buy_points' | 'templates' | 'free_points'
export type ShopPlatform = 'android'
export type PurchaseStatus = 'pending' | 'verified' | 'rejected' | 'duplicate' | 'refunded'
export type WalletDirection = 'credit' | 'debit'
export type WalletReason =
  | 'play_purchase'
  | 'rewarded_ad'
  | 'template_unlock'
  | 'admin_adjustment'
  | 'refund_reversal'
  | 'feature_use'

export interface ShopCatalogItemResponse {
  id: string
  type: ShopItemType
  title: string
  description?: string
  badge?: string | null
  ui_group: ShopUiGroup
  platform?: ShopPlatform
  is_active?: boolean
  sort_order?: number
  product_id?: string | null
  points_amount?: number | null
  billing_provider?: string | null
  template_id?: string | null
  cost_points?: number | null
  preview_image_url?: string | null
  reward_points?: number | null
  daily_limit?: number | null
  cooldown_seconds?: number | null
  ad_unit_key?: string | null
  metadata?: Record<string, unknown>
}

export interface CatalogResponse {
  buy_points: ShopCatalogItemResponse[]
  templates: ShopCatalogItemResponse[]
  free_points: ShopCatalogItemResponse | null
}

export interface PurchaseVerifyRequest {
  product_id: string
  purchase_token: string
  order_id?: string | null
  package_name?: string | null
  purchase_payload?: Record<string, unknown> | null
}

export interface PurchaseVerifyResponse {
  success: boolean
  message: string
  wallet: Record<string, unknown>
  granted_points?: number
  purchase_status: PurchaseStatus
}

export interface RewardedAdRequest {
  reward_item_id?: string | null
  catalog_item_id?: string | null
  ad_session_id?: string | null
  rewarded_event_payload?: Record<string, unknown> | null
}

export interface RewardedAdResponse {
  success: boolean
  message: string
  wallet: Record<string, unknown>
  granted_points: number
}

export interface TemplateUnlockRequest {
  catalog_item_id?: string | null
  template_id?: string | null
}

export interface TemplateUnlockState {
  template_id: string
  unlocked?: boolean
  unlocked_at?: string | null
  cost_points?: number | null
}

export interface TemplateUnlockResponse {
  success: boolean
  message: string
  wallet: Record<string, unknown>
  unlock: TemplateUnlockState
}

export interface UnlockedTemplatesResponse {
  unlocked_templates: string[]
}

export interface WalletTransactionResponse {
  id: string
  direction: WalletDirection
  amount: number
  reason: WalletReason
  reference_type?: string | null
  reference_id?: string | null
  status?: string
  metadata?: Record<string, unknown>
  created_at?: string | null
}

export interface WalletResponse {
  points_balance: number
  unlocked_templates: string[]
  recent_transactions: WalletTransactionResponse[]
  updated_at?: string | null
}

export interface FeatureSpendRequest {
  amount: number
  feature_key: string
  metadata?: Record<string, unknown>
}

export interface FeatureSpendResponse {
  success: boolean
  message: string
  wallet: Record<string, unknown>
}

function unwrapShopResponse<T>(response: T | { data?: unknown }) {
  return unwrapEnvelopeData<T>(response)
}

export async function getShopCatalog() {
  const response = await apiRequest<CatalogResponse>('/api/shop/catalog')
  return unwrapShopResponse<CatalogResponse>(response)
}

export async function verifyPlayPurchase(payload: PurchaseVerifyRequest) {
  const response = await apiRequest<PurchaseVerifyResponse>('/api/shop/purchases/verify-play', {
    method: 'POST',
    body: payload,
  })

  return unwrapShopResponse<PurchaseVerifyResponse>(response)
}

export async function claimRewardedAd(payload: RewardedAdRequest) {
  const response = await apiRequest<RewardedAdResponse>('/api/shop/rewards/rewarded-ad', {
    method: 'POST',
    body: payload,
  })

  return unwrapShopResponse<RewardedAdResponse>(response)
}

export async function unlockTemplate(payload: TemplateUnlockRequest) {
  const response = await apiRequest<TemplateUnlockResponse>('/api/shop/templates/unlock', {
    method: 'POST',
    body: payload,
  })

  return unwrapShopResponse<TemplateUnlockResponse>(response)
}

export async function getUnlockedTemplates() {
  const response = await apiRequest<UnlockedTemplatesResponse>('/api/shop/templates/unlocked')
  return unwrapShopResponse<UnlockedTemplatesResponse>(response)
}

export async function getWallet() {
  const response = await apiRequest<WalletResponse>('/api/wallet')
  return unwrapShopResponse<WalletResponse>(response)
}

export async function spendWalletPoints(payload: FeatureSpendRequest) {
  const response = await apiRequest<FeatureSpendResponse>('/api/wallet/spend', {
    method: 'POST',
    body: payload,
  })

  return unwrapShopResponse<FeatureSpendResponse>(response)
}
