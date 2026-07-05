import { NextResponse } from 'next/server'
import { z } from 'zod'

import { sendContactNotificationEmail } from '@/lib/contact-notification-email'

const contactSubmissionSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120, 'Name is too long'),
  email: z.string().trim().email('Enter a valid email address').max(254, 'Email is too long'),
  subject: z.string().trim().min(1, 'Subject is required').max(160, 'Subject is too long'),
  message: z.string().trim().min(1, 'Message is required').max(5000, 'Message is too long'),
  companyWebsite: z.string().trim().max(300).optional().default(''),
})

export async function POST(request: Request) {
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

  if (submission.companyWebsite) {
    return NextResponse.json({ success: true })
  }

  try {
    const { companyWebsite: _honeypot, ...emailSubmission } = submission
    await sendContactNotificationEmail(emailSubmission)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Contact notification email failed:', error)

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to send your message. Please try again.',
      },
      { status: 500 }
    )
  }
}
