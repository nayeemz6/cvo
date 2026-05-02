import { apiRequest } from '@/lib/api-client'
import { unwrapEnvelopeData } from '@/lib/api-utils'

export type AdminShopItemType = 'points_pack' | 'template_unlock' | 'rewarded_ad_reward'
export type AdminShopUiGroup = 'buy_points' | 'templates' | 'free_points'
export type AdminShopPlatform = 'android'
export type AdminBillingProvider = 'google_play'

export type PointsPackMetadata = {
  billing_provider: AdminBillingProvider
  product_id: string
  points_amount: number
  price_text?: string
}

export type TemplateUnlockMetadata = {
  template_id: string
  cost_points: number
  preview_image_url?: string
}

export type RewardedAdRewardMetadata = {
  reward_points: number
  daily_limit: number
  cooldown_seconds: number
  ad_unit_key?: string
}

export type AdminShopItemMetadata =
  | PointsPackMetadata
  | TemplateUnlockMetadata
  | RewardedAdRewardMetadata

export type AdminShopItem = {
  id: string
  type: AdminShopItemType
  title: string
  description?: string
  badge?: string
  ui_group: AdminShopUiGroup
  platform: AdminShopPlatform
  is_active: boolean
  sort_order: number
  metadata: AdminShopItemMetadata
}

export type AdminShopItemInput = Omit<AdminShopItem, 'id'>

export type AdminShopReorderItem = {
  id: string
  sort_order: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getRecordValue<T = unknown>(record: Record<string, unknown>, key: string) {
  return record[key] as T
}

function coerceString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function coerceOptionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function coerceNumber(value: unknown, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return fallback
}

function coerceBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeMetadata(
  type: AdminShopItemType,
  metadata: unknown
): AdminShopItemMetadata {
  const record = isRecord(metadata) ? metadata : {}

  if (type === 'points_pack') {
    return {
      billing_provider:
        coerceString(getRecordValue(record, 'billing_provider'), 'google_play') ===
        'google_play'
          ? 'google_play'
          : 'google_play',
      product_id: coerceString(getRecordValue(record, 'product_id')),
      points_amount: coerceNumber(getRecordValue(record, 'points_amount')),
      price_text: coerceOptionalString(getRecordValue(record, 'price_text')),
    }
  }

  if (type === 'template_unlock') {
    return {
      template_id: coerceString(getRecordValue(record, 'template_id')),
      cost_points: coerceNumber(getRecordValue(record, 'cost_points')),
      preview_image_url: coerceOptionalString(getRecordValue(record, 'preview_image_url')),
    }
  }

  return {
    reward_points: coerceNumber(getRecordValue(record, 'reward_points')),
    daily_limit: coerceNumber(getRecordValue(record, 'daily_limit')),
    cooldown_seconds: coerceNumber(getRecordValue(record, 'cooldown_seconds')),
    ad_unit_key: coerceOptionalString(getRecordValue(record, 'ad_unit_key')),
  }
}

function normalizeItem(value: unknown): AdminShopItem | null {
  if (!isRecord(value)) {
    return null
  }

  const type = coerceString(getRecordValue(value, 'type')) as AdminShopItemType

  if (!['points_pack', 'template_unlock', 'rewarded_ad_reward'].includes(type)) {
    return null
  }

  return {
    id: coerceString(getRecordValue(value, 'id')),
    type,
    title: coerceString(getRecordValue(value, 'title')),
    description: coerceOptionalString(getRecordValue(value, 'description')),
    badge: coerceOptionalString(getRecordValue(value, 'badge')),
    ui_group: (coerceString(getRecordValue(value, 'ui_group'), 'buy_points') ||
      'buy_points') as AdminShopUiGroup,
    platform: 'android',
    is_active: coerceBoolean(getRecordValue(value, 'is_active'), false),
    sort_order: coerceNumber(getRecordValue(value, 'sort_order')),
    metadata: normalizeMetadata(type, getRecordValue(value, 'metadata')),
  }
}

function extractItems(payload: unknown): unknown[] {
  const unwrapped = unwrapEnvelopeData<unknown>(payload)

  if (Array.isArray(unwrapped)) {
    return unwrapped
  }

  if (!isRecord(unwrapped)) {
    return []
  }

  const possibleKeys = ['items', 'results', 'shop_items', 'catalog', 'data']

  for (const key of possibleKeys) {
    const candidate = getRecordValue(unwrapped, key)
    if (Array.isArray(candidate)) {
      return candidate
    }
  }

  const directItem = normalizeItem(unwrapped)
  return directItem ? [unwrapped] : []
}

function extractSingleItem(payload: unknown) {
  const unwrapped = unwrapEnvelopeData<unknown>(payload)

  if (!isRecord(unwrapped)) {
    return null
  }

  const nestedItem = getRecordValue(unwrapped, 'item')
  return normalizeItem(nestedItem) || normalizeItem(unwrapped)
}

export async function getAdminShopItems() {
  const response = await apiRequest<unknown>('/api/admin/shop/items')
  return extractItems(response)
    .map(normalizeItem)
    .filter((item): item is AdminShopItem => Boolean(item))
    .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title))
}

export async function createAdminShopItem(payload: AdminShopItemInput) {
  const response = await apiRequest<unknown>('/api/admin/shop/items', {
    method: 'POST',
    body: payload,
  })

  return extractSingleItem(response)
}

export async function updateAdminShopItem(id: string, payload: Partial<AdminShopItemInput>) {
  const response = await apiRequest<unknown>(`/api/admin/shop/items/${id}`, {
    method: 'PATCH',
    body: payload,
  })

  return extractSingleItem(response)
}

export async function reorderAdminShopItems(items: AdminShopReorderItem[]) {
  return apiRequest<unknown>('/api/admin/shop/items/reorder', {
    method: 'POST',
    body: { items },
  })
}

export function getShopMetadataSummary(item: AdminShopItem) {
  if (item.type === 'points_pack') {
    const metadata = item.metadata as PointsPackMetadata
    return [
      metadata.product_id || 'No product ID',
      metadata.points_amount ? `${metadata.points_amount} pts` : '0 pts',
      metadata.price_text,
    ]
      .filter(Boolean)
      .join(' · ')
  }

  if (item.type === 'template_unlock') {
    const metadata = item.metadata as TemplateUnlockMetadata
    return [
      metadata.template_id || 'No template ID',
      metadata.cost_points ? `${metadata.cost_points} pts` : '0 pts',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  const metadata = item.metadata as RewardedAdRewardMetadata
  return [
    `${metadata.reward_points || 0} pts`,
    `daily ${metadata.daily_limit || 0}`,
    `${metadata.cooldown_seconds || 0}s cooldown`,
  ].join(' · ')
}

export function getDefaultAdminShopItemInput(
  type: AdminShopItemType = 'points_pack'
): AdminShopItemInput {
  if (type === 'template_unlock') {
    return {
      type,
      title: '',
      description: '',
      badge: '',
      ui_group: 'templates',
      platform: 'android',
      is_active: true,
      sort_order: 0,
      metadata: {
        template_id: '',
        cost_points: 0,
        preview_image_url: '',
      },
    }
  }

  if (type === 'rewarded_ad_reward') {
    return {
      type,
      title: '',
      description: '',
      badge: '',
      ui_group: 'free_points',
      platform: 'android',
      is_active: true,
      sort_order: 0,
      metadata: {
        reward_points: 0,
        daily_limit: 1,
        cooldown_seconds: 0,
        ad_unit_key: '',
      },
    }
  }

  return {
    type,
    title: '',
    description: '',
    badge: '',
    ui_group: 'buy_points',
    platform: 'android',
    is_active: true,
    sort_order: 0,
    metadata: {
      billing_provider: 'google_play',
      product_id: '',
      points_amount: 0,
      price_text: '',
    },
  }
}
