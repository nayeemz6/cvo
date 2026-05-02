import { NextRequest, NextResponse } from 'next/server'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const slot = request.nextUrl.searchParams.get('slot')?.trim()

  if (!slot) {
    return NextResponse.json({ message: 'Missing slot query parameter.' }, { status: 400 })
  }

  try {
    const db = getFirebaseAdminDb()
    const snapshot = await db.collection('ads_config').doc(slot).get()

    if (!snapshot.exists) {
      return NextResponse.json(null)
    }

    return NextResponse.json(snapshot.data() || null)
  } catch (error) {
    console.error(`Error fetching public ad config for slot ${slot}:`, error)

    return NextResponse.json(null)
  }
}
