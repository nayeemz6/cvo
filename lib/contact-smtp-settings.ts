import { apiRequest } from '@/lib/api-client'
export {
  DEFAULT_CONTACT_SMTP_SETTINGS,
  normalizeContactSmtpSettings,
  type ContactSmtpSettings,
} from '@/lib/contact-smtp-shared'

import {
  normalizeContactSmtpSettings,
  type ContactSmtpSettings,
} from '@/lib/contact-smtp-shared'

export const ADMIN_CONTACT_SMTP_PATH = '/api/admin/contact-smtp'
export const ADMIN_CONTACT_SMTP_TEST_PATH = '/api/admin/contact-smtp/test'

export async function getContactSmtpSettings() {
  const response = await apiRequest<unknown>(ADMIN_CONTACT_SMTP_PATH)
  return normalizeContactSmtpSettings(response)
}

export async function updateContactSmtpSettings(payload: ContactSmtpSettings) {
  const response = await apiRequest<unknown>(ADMIN_CONTACT_SMTP_PATH, {
    method: 'PATCH',
    body: payload,
  })

  return normalizeContactSmtpSettings(response)
}

export async function sendContactSmtpTest(payload: { to?: string }) {
  return apiRequest<unknown>(ADMIN_CONTACT_SMTP_TEST_PATH, {
    method: 'POST',
    body: payload,
  })
}
