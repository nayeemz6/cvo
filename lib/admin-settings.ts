import { apiRequest } from '@/lib/api-client'
import { ApiError, unwrapEnvelopeData } from '@/lib/api-utils'
import type {
  AboutLinksSettingsInput,
  EmailDeliverySettingsInput,
  FeaturePricingSettingsInput,
} from '@/lib/schemas'

export const ADMIN_FEATURE_PRICING_PATH = '/api/admin/settings/feature-pricing'
export const PUBLIC_FEATURE_PRICING_PATH = '/api/app/feature-pricing'
export const ADMIN_ABOUT_SETTINGS_PATH = '/api/admin/settings/about'
export const PUBLIC_ABOUT_SETTINGS_PATH = '/api/app/about'
export const ADMIN_EMAIL_DELIVERY_SETTINGS_PATH = '/api/admin/settings/email-delivery'
export const ADMIN_EMAIL_DELIVERY_TEST_PATH = '/api/admin/settings/email-delivery/test'

export const DEFAULT_FEATURE_PRICING_SETTINGS: FeaturePricingSettingsInput = {
  optimize_analysis_cost: 0,
  optimize_pdf_export_cost: 0,
  cover_letter_generation_cost: 0,
  cover_letter_pdf_export_cost: 0,
  build_cv_download_cost: 0,
}

export const DEFAULT_ABOUT_LINK_SETTINGS: AboutLinksSettingsInput = {
  company_name: '',
  website_url: '',
  support_email: '',
  privacy_policy_url: '',
  terms_of_service_url: '',
  eula_url: '',
}

export const DEFAULT_EMAIL_DELIVERY_SETTINGS: EmailDeliverySettingsInput = {
  smtpHost: '',
  smtpPort: 587,
  smtpUsername: '',
  smtpPassword: '',
  smtpEncryption: 'tls',
  fromEmail: '',
  fromName: '',
  welcomeEmailEnabled: true,
  adminActionEmailsEnabled: true,
  jobAlertEmailsEnabled: true,
}

export const FEATURE_PRICING_FIELDS: Array<{
  key: keyof FeaturePricingSettingsInput
  label: string
}> = [
  { key: 'optimize_analysis_cost', label: 'Optimize Analysis Cost' },
  { key: 'optimize_pdf_export_cost', label: 'Optimize PDF Export Cost' },
  { key: 'cover_letter_generation_cost', label: 'Cover Letter Generation Cost' },
  { key: 'cover_letter_pdf_export_cost', label: 'Cover Letter PDF Export Cost' },
  { key: 'build_cv_download_cost', label: 'Build CV Download Cost' },
]

export const ABOUT_LINK_FIELDS: Array<{
  key: keyof AboutLinksSettingsInput
  label: string
  type?: 'email' | 'url' | 'text'
}> = [
  { key: 'company_name', label: 'Company Name', type: 'text' },
  { key: 'website_url', label: 'Website URL', type: 'url' },
  { key: 'support_email', label: 'Support Email', type: 'email' },
  { key: 'privacy_policy_url', label: 'Privacy Policy URL', type: 'url' },
  { key: 'terms_of_service_url', label: 'Terms of Service URL', type: 'url' },
  { key: 'eula_url', label: 'EULA URL', type: 'url' },
]

export const EMAIL_DELIVERY_FIELDS: Array<{
  key: keyof EmailDeliverySettingsInput
  label: string
  type?: 'text' | 'email' | 'password' | 'number'
}> = [
  { key: 'smtpHost', label: 'SMTP Host', type: 'text' },
  { key: 'smtpPort', label: 'SMTP Port', type: 'number' },
  { key: 'smtpUsername', label: 'SMTP Username', type: 'text' },
  { key: 'smtpPassword', label: 'SMTP Password', type: 'password' },
  { key: 'fromEmail', label: 'From Email', type: 'email' },
  { key: 'fromName', label: 'From Name', type: 'text' },
]

export type AdminAboutSettingsResult = {
  settings: AboutLinksSettingsInput
  canSave: boolean
  source: 'admin' | 'public'
}

export type AdminEmailDeliverySettingsResult = {
  settings: EmailDeliverySettingsInput
  canSave: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function coerceNonNegativeInt(value: unknown, fallback = 0) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isInteger(parsed) && parsed >= 0) {
      return parsed
    }
  }

  return fallback
}

function coerceString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function normalizeFeaturePricingSettings(payload: unknown): FeaturePricingSettingsInput {
  const data = unwrapEnvelopeData<unknown>(payload)

  if (!isRecord(data)) {
    return { ...DEFAULT_FEATURE_PRICING_SETTINGS }
  }

  return {
    optimize_analysis_cost: coerceNonNegativeInt(
      data.optimize_analysis_cost,
      DEFAULT_FEATURE_PRICING_SETTINGS.optimize_analysis_cost
    ),
    optimize_pdf_export_cost: coerceNonNegativeInt(
      data.optimize_pdf_export_cost,
      DEFAULT_FEATURE_PRICING_SETTINGS.optimize_pdf_export_cost
    ),
    cover_letter_generation_cost: coerceNonNegativeInt(
      data.cover_letter_generation_cost,
      DEFAULT_FEATURE_PRICING_SETTINGS.cover_letter_generation_cost
    ),
    cover_letter_pdf_export_cost: coerceNonNegativeInt(
      data.cover_letter_pdf_export_cost,
      DEFAULT_FEATURE_PRICING_SETTINGS.cover_letter_pdf_export_cost
    ),
    build_cv_download_cost: coerceNonNegativeInt(
      data.build_cv_download_cost,
      DEFAULT_FEATURE_PRICING_SETTINGS.build_cv_download_cost
    ),
  }
}

function normalizeAboutLinksSettings(payload: unknown): AboutLinksSettingsInput {
  const data = unwrapEnvelopeData<unknown>(payload)

  if (!isRecord(data)) {
    return { ...DEFAULT_ABOUT_LINK_SETTINGS }
  }

  return {
    company_name: coerceString(data.company_name, DEFAULT_ABOUT_LINK_SETTINGS.company_name),
    website_url: coerceString(data.website_url, DEFAULT_ABOUT_LINK_SETTINGS.website_url),
    support_email: coerceString(data.support_email, DEFAULT_ABOUT_LINK_SETTINGS.support_email),
    privacy_policy_url: coerceString(
      data.privacy_policy_url,
      DEFAULT_ABOUT_LINK_SETTINGS.privacy_policy_url
    ),
    terms_of_service_url: coerceString(
      data.terms_of_service_url,
      DEFAULT_ABOUT_LINK_SETTINGS.terms_of_service_url
    ),
    eula_url: coerceString(data.eula_url, DEFAULT_ABOUT_LINK_SETTINGS.eula_url),
  }
}

function coerceBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeEmailDeliverySettings(payload: unknown): EmailDeliverySettingsInput {
  const data = unwrapEnvelopeData<unknown>(payload)

  if (!isRecord(data)) {
    return { ...DEFAULT_EMAIL_DELIVERY_SETTINGS }
  }

  return {
    smtpHost: coerceString(data.smtpHost, DEFAULT_EMAIL_DELIVERY_SETTINGS.smtpHost),
    smtpPort: coerceNonNegativeInt(data.smtpPort, DEFAULT_EMAIL_DELIVERY_SETTINGS.smtpPort),
    smtpUsername: coerceString(data.smtpUsername, DEFAULT_EMAIL_DELIVERY_SETTINGS.smtpUsername),
    smtpPassword: '',
    smtpEncryption:
      data.smtpEncryption === 'ssl' || data.smtpEncryption === 'tls' || data.smtpEncryption === 'none'
        ? data.smtpEncryption
        : DEFAULT_EMAIL_DELIVERY_SETTINGS.smtpEncryption,
    fromEmail: coerceString(data.fromEmail, DEFAULT_EMAIL_DELIVERY_SETTINGS.fromEmail),
    fromName: coerceString(data.fromName, DEFAULT_EMAIL_DELIVERY_SETTINGS.fromName),
    welcomeEmailEnabled: coerceBoolean(
      data.welcomeEmailEnabled,
      DEFAULT_EMAIL_DELIVERY_SETTINGS.welcomeEmailEnabled
    ),
    adminActionEmailsEnabled: coerceBoolean(
      data.adminActionEmailsEnabled,
      DEFAULT_EMAIL_DELIVERY_SETTINGS.adminActionEmailsEnabled
    ),
    jobAlertEmailsEnabled: coerceBoolean(
      data.jobAlertEmailsEnabled,
      DEFAULT_EMAIL_DELIVERY_SETTINGS.jobAlertEmailsEnabled
    ),
  }
}

export async function getAdminFeaturePricingSettings() {
  const response = await apiRequest<unknown>(ADMIN_FEATURE_PRICING_PATH)
  return normalizeFeaturePricingSettings(response)
}

export async function updateAdminFeaturePricingSettings(
  payload: FeaturePricingSettingsInput
) {
  const response = await apiRequest<unknown>(ADMIN_FEATURE_PRICING_PATH, {
    method: 'PATCH',
    body: payload,
  })

  return normalizeFeaturePricingSettings(response)
}

export async function getPublicFeaturePricingSettings() {
  const response = await apiRequest<unknown>(PUBLIC_FEATURE_PRICING_PATH, {
    auth: false,
  })

  return normalizeFeaturePricingSettings(response)
}

export async function getAdminAboutSettings(): Promise<AdminAboutSettingsResult> {
  try {
    const response = await apiRequest<unknown>(ADMIN_ABOUT_SETTINGS_PATH)
    return {
      settings: normalizeAboutLinksSettings(response),
      canSave: true,
      source: 'admin',
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      const fallbackResponse = await apiRequest<unknown>(PUBLIC_ABOUT_SETTINGS_PATH, {
        auth: false,
      })

      return {
        settings: normalizeAboutLinksSettings(fallbackResponse),
        canSave: false,
        source: 'public',
      }
    }

    throw error
  }
}

export async function updateAdminAboutSettings(payload: AboutLinksSettingsInput) {
  try {
    const response = await apiRequest<unknown>(ADMIN_ABOUT_SETTINGS_PATH, {
      method: 'PATCH',
      body: payload,
    })

    return normalizeAboutLinksSettings(response)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      throw new Error(
        'About Links can be read from /api/app/about, but the admin save endpoint /api/admin/settings/about is not available yet.'
      )
    }

    throw error
  }
}

export async function getAdminEmailDeliverySettings(): Promise<AdminEmailDeliverySettingsResult> {
  try {
    const response = await apiRequest<unknown>(ADMIN_EMAIL_DELIVERY_SETTINGS_PATH)
    return {
      settings: normalizeEmailDeliverySettings(response),
      canSave: true,
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return {
        settings: { ...DEFAULT_EMAIL_DELIVERY_SETTINGS },
        canSave: false,
      }
    }

    throw error
  }
}

export async function updateAdminEmailDeliverySettings(payload: EmailDeliverySettingsInput) {
  try {
    const response = await apiRequest<unknown>(ADMIN_EMAIL_DELIVERY_SETTINGS_PATH, {
      method: 'PATCH',
      body: payload,
    })

    return normalizeEmailDeliverySettings(response)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      throw new Error(
        'Email delivery settings cannot be saved yet because /api/admin/settings/email-delivery is not available on the backend.'
      )
    }

    throw error
  }
}

export async function sendAdminEmailDeliveryTest(payload: { to: string }) {
  try {
    return await apiRequest<unknown>(ADMIN_EMAIL_DELIVERY_TEST_PATH, {
      method: 'POST',
      body: payload,
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      throw new Error(
        'Test email cannot be sent yet because /api/admin/settings/email-delivery/test is not available on the backend.'
      )
    }

    throw error
  }
}
