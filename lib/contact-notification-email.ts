import nodemailer from 'nodemailer'

type ContactSubmissionEmailInput = {
  name: string
  email: string
  subject: string
  message: string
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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function sendContactNotificationEmail(input: ContactSubmissionEmailInput) {
  const config = getContactEmailConfig()

  if (!config) {
    return {
      status: 'skipped' as const,
      reason: 'SMTP environment variables are not configured.',
    }
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.encryption === 'ssl',
    requireTLS: config.encryption === 'tls',
    auth: {
      user: config.user,
      pass: config.pass,
    },
  })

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
    from: `"${config.fromName.replace(/"/g, "'")}" <${config.fromEmail}>`,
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
