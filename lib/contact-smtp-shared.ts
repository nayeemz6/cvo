export type ContactSmtpSettings = {
  host: string
  port: number
  username: string
  password?: string
  encryption: 'ssl' | 'tls' | 'none'
  fromEmail: string
  fromName: string
  notificationEmail: string
  enabled: boolean
  hasPassword?: boolean
}

export const DEFAULT_CONTACT_SMTP_SETTINGS: ContactSmtpSettings = {
  host: 'mail.privateemail.com',
  port: 465,
  username: 'support@cvoptimizer.com',
  password: '',
  encryption: 'ssl',
  fromEmail: 'support@cvoptimizer.com',
  fromName: 'CVOPTIMIZER',
  notificationEmail: 'support@cvoptimizer.com',
  enabled: true,
  hasPassword: false,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function coerceString(value: unknown, fallback: string) {
  return typeof value === 'string' ? value : fallback
}

function coercePort(value: unknown, fallback: number) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback
}

function coerceEncryption(value: unknown): ContactSmtpSettings['encryption'] {
  return value === 'ssl' || value === 'tls' || value === 'none'
    ? value
    : DEFAULT_CONTACT_SMTP_SETTINGS.encryption
}

export function normalizeContactSmtpSettings(value: unknown): ContactSmtpSettings {
  if (!isRecord(value)) {
    return { ...DEFAULT_CONTACT_SMTP_SETTINGS }
  }

  return {
    host: coerceString(value.host, DEFAULT_CONTACT_SMTP_SETTINGS.host),
    port: coercePort(value.port, DEFAULT_CONTACT_SMTP_SETTINGS.port),
    username: coerceString(value.username, DEFAULT_CONTACT_SMTP_SETTINGS.username),
    password: '',
    encryption: coerceEncryption(value.encryption),
    fromEmail: coerceString(value.fromEmail, DEFAULT_CONTACT_SMTP_SETTINGS.fromEmail),
    fromName: coerceString(value.fromName, DEFAULT_CONTACT_SMTP_SETTINGS.fromName),
    notificationEmail: coerceString(
      value.notificationEmail,
      DEFAULT_CONTACT_SMTP_SETTINGS.notificationEmail
    ),
    enabled: typeof value.enabled === 'boolean' ? value.enabled : DEFAULT_CONTACT_SMTP_SETTINGS.enabled,
    hasPassword: typeof value.hasPassword === 'boolean' ? value.hasPassword : false,
  }
}
