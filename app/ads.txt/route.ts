import { NextResponse } from 'next/server'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'

export async function GET() {
  try {
    const adsenseDoc = await getDoc(doc(db, 'site_config', 'adsense'))
    const publisherId = adsenseDoc.exists() ? adsenseDoc.data().publisherId : ''

    if (!publisherId || typeof publisherId !== 'string') {
      return new NextResponse('', {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }

    const normalizedPublisherId = publisherId.startsWith('ca-') ? publisherId.replace(/^ca-/, '') : publisherId
    const content = `google.com, ${normalizedPublisherId}, DIRECT, f08c47fec0942fa0`

    return new NextResponse(content, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  } catch (error) {
    console.error('Error generating ads.txt:', error)
    return new NextResponse('', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
}
