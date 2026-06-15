import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { z } from 'zod'

import { verifyAdminApiRequest } from '@/lib/admin-api-auth'
import { DEFAULT_CONTACT_SMTP_SETTINGS } from '@/lib/contact-smtp-shared'
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

const SETTINGS_COLLECTION = 'site_config'
const SETTINGS_DOC_ID = 'contact_smtp'

const contactSmtpSettingsSchema = z
  .object({
    host: z.string().trim().min(1, 'SMTP host is required'),
    port: z.coerce.number().int().min(1, 'SMTP port is required').max(65535, 'Invalid SMTP port'),
    username: z.string().trim().min(1, 'SMTP username is required'),
    password: z.string().optional().default(''),
    encryption: z.enum(['ssl', 'tls', 'none']).default('ssl'),
    fromEmail: z.string().email('Invalid sender email address'),
    fromName: z.string().trim().min(1, 'Sender name is required'),
    notificationEmail: z.string().email('Invalid notification email address'),
    enabled: z.boolean().default(true),
  })
  .superRefine((value, context) => {
    if (value.encryption === 'ssl' && value.port === 587) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['port'],
        message: 'Use port 465 with SSL, or change encryption to TLS for port 587.',
      })
    }
  })

function publicSettings(data: FirebaseFirestore.DocumentData | undefined) {
  return {
    ...DEFAULT_CONTACT_SMTP_SETTINGS,
    ...(data || {}),
    password: '',
    hasPassword: Boolean(data?.password),
  }
}

export async function GET(request: NextRequest) {
  const authResult = await verifyAdminApiRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  try {
    const snapshot = await getFirebaseAdminDb().collection(SETTINGS_COLLECTION).doc(SETTINGS_DOC_ID).get()
    return NextResponse.json(publicSettings(snapshot.exists ? snapshot.data() : undefined))
  } catch (error) {
    console.error('Error loading contact SMTP settings:', error)
    return NextResponse.json({ message: 'Unable to load contact SMTP settings.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const authResult = await verifyAdminApiRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  let payload: z.infer<typeof contactSmtpSettingsSchema>

  try {
    payload = contactSmtpSettingsSchema.parse(await request.json())
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ detail: error.issues }, { status: 422 })
    }

    return NextResponse.json({ message: 'Invalid contact SMTP settings.' }, { status: 400 })
  }

  try {
    const docRef = getFirebaseAdminDb().collection(SETTINGS_COLLECTION).doc(SETTINGS_DOC_ID)
    const updatePayload: Record<string, unknown> = {
      host: payload.host,
      port: payload.port,
      username: payload.username,
      encryption: payload.encryption,
      fromEmail: payload.fromEmail,
      fromName: payload.fromName,
      notificationEmail: payload.notificationEmail,
      enabled: payload.enabled,
      updatedAt: FieldValue.serverTimestamp(),
    }

    if (payload.password.trim()) {
      updatePayload.password = payload.password
    }

    await docRef.set(updatePayload, { merge: true })
    const savedSnapshot = await docRef.get()

    return NextResponse.json(publicSettings(savedSnapshot.data()))
  } catch (error) {
    console.error('Error saving contact SMTP settings:', error)
    return NextResponse.json({ message: 'Unable to save contact SMTP settings.' }, { status: 500 })
  }
}
