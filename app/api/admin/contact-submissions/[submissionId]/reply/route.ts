import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { z } from 'zod'

import { verifyAdminApiRequest } from '@/lib/admin-api-auth'
import { sendContactReplyEmail } from '@/lib/contact-notification-email'
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { createRateLimitKey, enforceRateLimit, validateContentLength } from '@/lib/server-security'

export const dynamic = 'force-dynamic'

const replySchema = z.object({
  message: z.string().trim().min(1, 'Reply message is required').max(5000, 'Reply is too long'),
})

function getString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ submissionId: string }> }
) {
  const rateLimitResponse = enforceRateLimit(createRateLimitKey(request, 'admin-contact-reply'), {
    maxRequests: 20,
    windowMs: 15 * 60 * 1000,
  })

  if (rateLimitResponse) {
    return rateLimitResponse
  }

  const contentLengthResponse = validateContentLength(request, 16 * 1024)

  if (contentLengthResponse) {
    return contentLengthResponse
  }

  const authResult = await verifyAdminApiRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  let payload: z.infer<typeof replySchema>

  try {
    payload = replySchema.parse(await request.json())
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ detail: error.issues }, { status: 422 })
    }

    return NextResponse.json({ message: 'Invalid reply request.' }, { status: 400 })
  }

  const { submissionId } = await context.params

  try {
    const db = getFirebaseAdminDb()
    const submissionRef = db.collection('contact_submissions').doc(submissionId)
    const submissionSnapshot = await submissionRef.get()

    if (!submissionSnapshot.exists) {
      return NextResponse.json({ message: 'Contact message was not found.' }, { status: 404 })
    }

    const submission = submissionSnapshot.data() || {}
    const recipientEmail = getString(submission.email)

    if (!recipientEmail) {
      return NextResponse.json({ message: 'Contact message does not have a reply email address.' }, { status: 400 })
    }

    const emailResult = await sendContactReplyEmail({
      to: recipientEmail,
      recipientName: getString(submission.name),
      originalSubject: getString(submission.subject) || 'Your CVOPTIMIZER message',
      replyMessage: payload.message,
      originalMessage: getString(submission.message),
    })

    if (emailResult.status !== 'sent') {
      return NextResponse.json(
        { message: emailResult.reason || 'Contact SMTP is not configured yet.' },
        { status: 400 }
      )
    }

    const reply = {
      message: payload.message,
      sentTo: recipientEmail,
      sentBy: authResult.decodedToken?.email || null,
      sentAt: new Date().toISOString(),
    }

    await submissionRef.update({
      status: 'replied',
      repliedAt: FieldValue.serverTimestamp(),
      replies: FieldValue.arrayUnion(reply),
    })

    return NextResponse.json({ success: true, reply })
  } catch (error) {
    console.error('Error sending contact reply:', error)
    const message = error instanceof Error ? error.message : 'Unable to send reply.'
    return NextResponse.json({ message }, { status: 500 })
  }
}
