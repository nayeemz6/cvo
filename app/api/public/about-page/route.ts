import { NextResponse } from 'next/server'

import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import type { AboutPageInput } from '@/lib/schemas'

export const dynamic = 'force-dynamic'

const defaultAboutContent: AboutPageInput = {
  title: 'About CVOPTIMIZER',
  subtitle:
    "We're on a mission to help job seekers stand out and land their dream roles with stronger applications and clearer career tools.",
  missionTitle: 'Our Mission',
  missionText:
    'Help job seekers improve their CVs, strengthen ATS compatibility, and apply with more confidence in a competitive market.',
  visionTitle: 'Our Vision',
  visionText:
    'Create a world where qualified candidates are not overlooked because their CVs are unclear, weakly structured, or hard for hiring systems to read.',
  valuesTitle: 'Our Values',
  valuesText:
    'We believe in clarity, practical guidance, and tools that make the job search less stressful and more effective.',
  storyTitle: 'Our Story',
  storyParagraphOne:
    'CVOPTIMIZER was created to solve a simple problem: too many strong candidates were being missed because their CVs were not aligned with modern hiring systems.',
  storyParagraphTwo:
    'We built the platform to give job seekers a better way to prepare, improve, and present themselves with confidence.',
  storyParagraphThree:
    'Today, we continue to refine the experience so more people can move faster, write better applications, and land better opportunities.',
  ctaTitle: 'Join Thousands of Job Seekers',
  ctaText:
    'Start improving your CV today and take the next step toward better job opportunities with more confidence.',
  ctaButtonText: 'Get Started for Free',
  ctaButtonLink: '/cvoptimizer',
}

export async function GET() {
  try {
    const db = getFirebaseAdminDb()
    const doc = await db.collection('site_config').doc('about').get()

    return NextResponse.json({
      ...defaultAboutContent,
      ...(doc.exists ? (doc.data() as Partial<AboutPageInput>) : {}),
    })
  } catch (error) {
    console.error('Error fetching public about page content:', error)

    return NextResponse.json(defaultAboutContent)
  }
}
