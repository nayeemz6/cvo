import nodemailer from 'nodemailer'

import { DEFAULT_CONTACT_SMTP_SETTINGS } from '@/lib/contact-smtp-shared'
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'

type ContactSubmissionEmailInput = {
  name: string
  email: string
  subject: string
  message: string
}

type ContactReplyEmailInput = {
  to: string
  recipientName: string
  originalSubject: string
  replyMessage: string
  originalMessage: string
}

type ContactEmailConfig = {
  host: string
  port: number
  user: string
  pass: string
  encryption: 'ssl' | 'tls' | 'none'
  fromEmail: string
  fromName: string
  to: string
}

function readOptionalEnv(name: string) {
  const value = process.env[name]
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

function readContactEnv(name: string, fallbackName: string) {
  return readOptionalEnv(name) || readOptionalEnv(fallbackName)
}

function readPort() {
  const rawPort = readContactEnv('CONTACT_SMTP_PORT', 'SMTP_PORT')
  const parsedPort = Number(rawPort)

  if (Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535) {
    return parsedPort
  }

  return 465
}

function readEncryption(): ContactEmailConfig['encryption'] {
  const value = readContactEnv('CONTACT_SMTP_ENCRYPTION', 'SMTP_ENCRYPTION').toLowerCase()

  if (value === 'ssl' || value === 'tls' || value === 'none') {
    return value
  }

  return 'ssl'
}

function getContactEmailConfig(): ContactEmailConfig | null {
  const defaultMailbox = 'support@cvoptimizer.com'
  const config = {
    host: readContactEnv('CONTACT_SMTP_HOST', 'SMTP_HOST') || 'mail.privateemail.com',
    port: readPort(),
    user:
      readContactEnv('CONTACT_SMTP_USER', 'SMTP_USER') ||
      readContactEnv('CONTACT_SMTP_USERNAME', 'SMTP_USERNAME') ||
      defaultMailbox,
    pass:
      readContactEnv('CONTACT_SMTP_PASS', 'SMTP_PASS') ||
      readContactEnv('CONTACT_SMTP_PASSWORD', 'SMTP_PASSWORD'),
    encryption: readEncryption(),
    fromEmail: readContactEnv('CONTACT_SMTP_FROM_EMAIL', 'SMTP_FROM_EMAIL') || defaultMailbox,
    fromName: readContactEnv('CONTACT_SMTP_FROM_NAME', 'SMTP_FROM_NAME') || 'CVOPTIMIZER',
    to: readOptionalEnv('CONTACT_NOTIFICATION_EMAIL') || defaultMailbox,
  }

  if (!config.host || !config.user || !config.pass || !config.fromEmail) {
    return null
  }

  return config
}

async function getStoredContactEmailConfig(): Promise<ContactEmailConfig | null> {
  try {
    const snapshot = await getFirebaseAdminDb().collection('site_config').doc('contact_smtp').get()

    if (!snapshot.exists) {
      return null
    }

    const data = snapshot.data()

    if (!data?.enabled || !data.password) {
      return null
    }

    return {
      host: typeof data.host === 'string' && data.host.trim() ? data.host.trim() : DEFAULT_CONTACT_SMTP_SETTINGS.host,
      port:
        typeof data.port === 'number' && Number.isInteger(data.port) && data.port > 0 && data.port <= 65535
          ? data.port
          : DEFAULT_CONTACT_SMTP_SETTINGS.port,
      user:
        typeof data.username === 'string' && data.username.trim()
          ? data.username.trim()
          : DEFAULT_CONTACT_SMTP_SETTINGS.username,
      pass: typeof data.password === 'string' ? data.password : '',
      encryption:
        data.encryption === 'ssl' || data.encryption === 'tls' || data.encryption === 'none'
          ? data.encryption
          : DEFAULT_CONTACT_SMTP_SETTINGS.encryption,
      fromEmail:
        typeof data.fromEmail === 'string' && data.fromEmail.trim()
          ? data.fromEmail.trim()
          : DEFAULT_CONTACT_SMTP_SETTINGS.fromEmail,
      fromName:
        typeof data.fromName === 'string' && data.fromName.trim()
          ? data.fromName.trim()
          : DEFAULT_CONTACT_SMTP_SETTINGS.fromName,
      to:
        typeof data.notificationEmail === 'string' && data.notificationEmail.trim()
          ? data.notificationEmail.trim()
          : DEFAULT_CONTACT_SMTP_SETTINGS.notificationEmail,
    }
  } catch (error) {
    console.error('Error loading stored contact SMTP settings:', error)
    return null
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function sendContactNotificationEmail(input: ContactSubmissionEmailInput) {
  const config = (await getStoredContactEmailConfig()) || getContactEmailConfig()

  if (!config) {
    return {
      status: 'skipped' as const,
      reason: 'SMTP environment variables are not configured.',
    }
  }

  const transporter = createContactTransport(config)

  const text = [
    'New CVOPTIMIZER contact message',
    '',
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    `Subject: ${input.subject}`,
    '',
    input.message,
  ].join('\n')

  const htmlMessage = escapeHtml(input.message).replace(/\n/g, '<br />')

  await transporter.sendMail({
    from: formatSender(config),
    to: config.to,
    replyTo: input.email,
    subject: `[CVOPTIMIZER Contact] ${input.subject}`,
    text,
    html: `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <h2 style="margin: 0 0 16px;">New CVOPTIMIZER contact message</h2>
        <p><strong>Name:</strong> ${escapeHtml(input.name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(input.email)}</p>
        <p><strong>Subject:</strong> ${escapeHtml(input.subject)}</p>
        <hr style="border: 0; border-top: 1px solid #d1d5db; margin: 20px 0;" />
        <p>${htmlMessage}</p>
      </div>
    `,
  })

  return {
    status: 'sent' as const,
    recipient: config.to,
  }
}

function createContactTransport(config: ContactEmailConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.encryption === 'ssl',
    requireTLS: config.encryption === 'tls',
    auth: {
      user: config.user,
      pass: config.pass,
    },
  })
}

function formatSender(config: ContactEmailConfig) {
  return `"${config.fromName.replace(/"/g, "'")}" <${config.fromEmail}>`
}

export async function sendContactReplyEmail(input: ContactReplyEmailInput) {
  const config = (await getStoredContactEmailConfig()) || getContactEmailConfig()

  if (!config) {
    return {
      status: 'skipped' as const,
      reason: 'Contact SMTP is not configured.',
    }
  }

  const transporter = createContactTransport(config)
  const replyText = [
    `Hi ${input.recipientName || 'there'},`,
    '',
    input.replyMessage,
    '',
    '---',
    'Original message:',
    input.originalMessage,
  ].join('\n')
  const htmlReply = escapeHtml(input.replyMessage).replace(/\n/g, '<br />')
  const htmlOriginal = escapeHtml(input.originalMessage).replace(/\n/g, '<br />')

  await transporter.sendMail({
    from: formatSender(config),
    to: input.to,
    replyTo: config.fromEmail,
    subject: `Re: ${input.originalSubject}`,
    text: replyText,
    html: `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <p>Hi ${escapeHtml(input.recipientName || 'there')},</p>
        <p>${htmlReply}</p>
        <hr style="border: 0; border-top: 1px solid #d1d5db; margin: 24px 0;" />
        <p style="font-size: 13px; color: #6b7280; margin-bottom: 8px;">Original message:</p>
        <blockquote style="border-left: 4px solid #d1d5db; margin: 0; padding-left: 14px; color: #374151;">
          ${htmlOriginal}
        </blockquote>
      </div>
    `,
  })

  return {
    status: 'sent' as const,
    recipient: input.to,
  }
}
