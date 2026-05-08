import type { Metadata } from 'next'
import { notFound } from 'next/navigation';

import { SitePageContent } from '@/components/site-page-content';
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server';
import { isCustomPageEnabled } from '@/lib/page-visibility';
import { siteConfig } from '@/lib/seo';

type StoredCustomPage = {
  title?: string
  metaTitle?: string
  metaDescription?: string
  content?: string
  enabled?: boolean
}

function plainTextFromMarkdown(value: string) {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function getCustomPageBySlug(slug: string) {
  try {
    const db = getFirebaseAdminDb()
    const snapshot = await db.collection('pages').where('slug', '==', slug).limit(1).get()

    if (snapshot.empty) {
      return null
    }

    return snapshot.docs[0].data() as StoredCustomPage
  } catch (error) {
    console.error(`Error loading custom page metadata for "${slug}":`, error)
    return null
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const page = await getCustomPageBySlug(slug)

  if (!page || page.enabled === false) {
    return {
      title: 'Page Not Found | CVOPTIMIZER',
      robots: { index: false, follow: false },
    }
  }

  const title = page.metaTitle || page.title || 'CVOPTIMIZER'
  const description =
    page.metaDescription ||
    (page.content ? plainTextFromMarkdown(page.content).slice(0, 155) : '') ||
    'Helpful career guidance and CVOPTIMIZER resources for job seekers.'
  const canonical = `${siteConfig.url}/pages/${slug}`

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  }
}

export default async function CustomPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (!(await isCustomPageEnabled(slug))) {
    notFound();
  }

  return (
    <SitePageContent
      slug={slug}
      fallbackTitle="Custom Page"
      fallbackContent=""
      allowFallback={false}
    />
  );
}
