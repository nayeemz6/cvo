import { NextResponse } from 'next/server'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { DEFAULT_PREMIUM_SETTINGS, mergePremiumSettings } from '@/lib/premium'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const db = getFirebaseAdminDb()
    const snapshot = await db.collection('site_config').doc('premium_settings').get()
    const data = snapshot.exists ? snapshot.data() : null

    return NextResponse.json(mergePremiumSettings(data))
  } catch (error) {
    console.error('Error fetching public premium settings:', error)

    return NextResponse.json(DEFAULT_PREMIUM_SETTINGS)
  }
}
