import type { NextRequest } from 'next/server'
import { handleMarketingForm, marketingLinkPage } from '@/lib/marketing-link-page'

export const dynamic = 'force-dynamic'
export function GET() { return marketingLinkPage('unsubscribe') }
export function POST(request: NextRequest) { return handleMarketingForm(request, 'unsubscribe') }
