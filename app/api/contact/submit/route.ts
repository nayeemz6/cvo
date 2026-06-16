import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { z } from 'zod'

import { sendContactNotificationEmail } from '@/lib/contact-notification-email'
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { createRateLimitKey, enforceRateLimit, validateContentLength } from '@/lib/server-security'

const contactSubmissionSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120, 'Name is too long'),
  email: z.string().trim().email('Enter a valid email address').max(254, 'Email is too long'),
  subject: z.string().trim().min(1, 'Subject is required').max(160, 'Subject is too long'),
  message: z.string().trim().min(1, 'Message is required').max(5000, 'Message is too long'),
})

function getRouteErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

export async function POST(request: NextRequest) {
  const rateLimitResponse = enforceRateLimit(createRateLimitKey(request, 'contact-submit'), {
    maxRequests: 5,
    windowMs: 15 * 60 * 1000,
  })

  if (rateLimitResponse) {
    return rateLimitResponse
  }

  const contentLengthResponse = validateContentLength(request, 16 * 1024)

  if (contentLengthResponse) {
    return contentLengthResponse
  }

  let submission: z.infer<typeof contactSubmissionSchema>

  try {
    const body = await request.json()
    submission = contactSubmissionSchema.parse(body)
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message || 'Please check the contact form fields.'
        : 'Invalid contact form request.'

    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  try {
    const db = getFirebaseAdminDb()
    const docRef = await db.collection('contact_submissions').add({
      ...submission,
      createdAt: FieldValue.serverTimestamp(),
      status: 'new',
      emailNotification: {
        status: 'pending',
        recipient: process.env.CONTACT_NOTIFICATION_EMAIL || 'support@cvoptimizer.com',
      },
    })

    try {
      const emailResult = await sendContactNotificationEmail(submission)

      await docRef.update({
        emailNotification: {
          ...emailResult,
          updatedAt: FieldValue.serverTimestamp(),
        },
      })
    } catch (emailError) {
      console.error('Contact notification email failed:', emailError)

      await docRef.update({
        emailNotification: {
          status: 'failed',
          recipient: process.env.CONTACT_NOTIFICATION_EMAIL || 'support@cvoptimizer.com',
          error: getRouteErrorMessage(emailError).slice(0, 500),
          updatedAt: FieldValue.serverTimestamp(),
        },
      })
    }

    return NextResponse.json({ success: true, id: docRef.id })
  } catch (error) {
    console.error('Contact submission failed:', error)

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to send your message. Please try again.',
      },
      { status: 500 }
    )
  }
}
