import { NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'

const fallbackFaqItems = [
  {
    question: 'How does CVOPTIMIZER help improve my CV?',
    answer:
      'CVOPTIMIZER helps you strengthen your CV content, improve structure, and align your application more closely with the roles you want to target.',
  },
  {
    question: 'Can I check whether my CV is ATS-friendly?',
    answer:
      'Yes. You can use the ATS checker to review compatibility, identify missing keywords, and spot formatting issues that may affect screening.',
  },
  {
    question: 'Do I need to build a new CV from scratch?',
    answer:
      'No. You can either improve an existing CV or create a new one, depending on where you are in your job search.',
  },
  {
    question: 'Can I use the platform for different job applications?',
    answer:
      'Yes. You can tailor your CV for different roles and industries so each application feels more relevant and focused.',
  },
  {
    question: 'Where can I get help if I run into an issue?',
    answer:
      'If you need support, head to the contact page and send a message. You can also use the guidance across the site to find the right tool for your next step.',
  },
]

const getCachedFaqItems = unstable_cache(async () => {
  const snapshot = await getFirebaseAdminDb().collection('faqs').get()

  return snapshot.docs
    .map((doc) => doc.data() as { question?: string; answer?: string; createdAt?: { toDate?: () => Date } })
    .filter((item) => item.question && item.answer)
    .sort((a, b) => {
      const aTime = a.createdAt?.toDate?.()?.getTime?.() ?? 0
      const bTime = b.createdAt?.toDate?.()?.getTime?.() ?? 0
      return bTime - aTime
    })
    .map((item) => ({
      question: item.question as string,
      answer: item.answer as string,
    }))
}, ['public-faq-items'], { revalidate: 60 })

export async function GET() {
  try {
    const items = await getCachedFaqItems()

    return NextResponse.json(items.length > 0 ? items : fallbackFaqItems)
  } catch (error) {
    console.error('Error fetching public FAQs:', error)

    return NextResponse.json(fallbackFaqItems)
  }
}
