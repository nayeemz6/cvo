import { NextRequest, NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

const getCachedAdConfig = unstable_cache(async (slot: string) => {
  const snapshot = await getFirebaseAdminDb().collection('ads_config').doc(slot).get()
  return snapshot.exists ? snapshot.data() || null : null
}, ['public-ad-config'], { revalidate: 60 })

export async function GET(request: NextRequest) {
  const slot = request.nextUrl.searchParams.get('slot')?.trim()

  if (!slot) {
    return NextResponse.json({ message: 'Missing slot query parameter.' }, { status: 400 })
  }

  try {
    return NextResponse.json(await getCachedAdConfig(slot))
  } catch (error) {
    console.error(`Error fetching public ad config for slot ${slot}:`, error)

    return NextResponse.json(null)
  }
}
