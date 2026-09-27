import { submitMarketingToken } from '@/lib/marketing-link-page'
import type { NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'

// RFC 8058: only the provider's explicit POST changes state; GET/HEAD never do.
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  if (process.env.MARKETING_ONE_CLICK_ENABLED !== 'true') return new Response(null, { status: 404 })
  const { token } = await context.params
  if (!/^[a-f0-9]{64}$/.test(token)) return new Response(null, { status: 400 })
  try {
    const body = await request.text()
    if (body.length > 128 || new URLSearchParams(body).get('List-Unsubscribe') !== 'One-Click') return new Response(null, { status: 400 })
    return new Response(null, { status: await submitMarketingToken('unsubscribe', token) ? 200 : 400, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return new Response(null, { status: 503 })
  }
}

export function GET() { return new Response('Use the unsubscribe link in the email body to review your preference.', { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' } }) }
