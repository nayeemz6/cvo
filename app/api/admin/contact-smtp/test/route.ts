import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { verifyAdminApiRequest } from '@/lib/admin-api-auth'
import { sendContactNotificationEmail } from '@/lib/contact-notification-email'

export const dynamic = 'force-dynamic'

const testPayloadSchema = z.object({
  to: z.string().email().optional(),
})

export async function POST(request: NextRequest) {
  const authResult = await verifyAdminApiRequest(request)

  if (authResult.error) {
    return authResult.error
  }

  let payload: z.infer<typeof testPayloadSchema>

  try {
    payload = testPayloadSchema.parse(await request.json())
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ detail: error.issues }, { status: 422 })
    }

    return NextResponse.json({ message: 'Invalid test email request.' }, { status: 400 })
  }

  try {
    const result = await sendContactNotificationEmail({
      name: 'CVOPTIMIZER SMTP Test',
      email: payload.to || 'support@cvoptimizer.com',
      subject: 'Contact SMTP test',
      message: 'This is a test message from the CVOPTIMIZER admin SMTP Server settings.',
    })

    if (result.status !== 'sent') {
      return NextResponse.json(
        { message: result.reason || 'Contact SMTP is not configured yet.' },
        { status: 400 }
      )
    }

    return NextResponse.json({ success: true, result })
  } catch (error) {
    console.error('Contact SMTP test failed:', error)
    const message = error instanceof Error ? error.message : 'Unable to send contact SMTP test email.'
    return NextResponse.json({ message }, { status: 500 })
  }
}
