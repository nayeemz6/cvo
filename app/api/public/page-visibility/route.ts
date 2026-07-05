import { NextResponse } from 'next/server'

import { getPublicPageVisibilityPayload } from '@/lib/page-visibility'

export const revalidate = 60

export async function GET() {
  try {
    return NextResponse.json(await getPublicPageVisibilityPayload())
  } catch (error) {
    console.error('Error fetching public page visibility:', error)
    return NextResponse.json({ builtIn: {}, builtInPages: [] })
  }
}

