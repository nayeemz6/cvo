import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BlogPageClient } from '@/components/blog-page-client'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'

export const metadata: Metadata = {
  title: 'Career Blog and Resume Tips | CVOPTIMIZER',
  description: 'Read resume tips, ATS guidance, job search advice, and career articles from CVOPTIMIZER.',
  alternates: { canonical: '/blog' },
  openGraph: {
    title: 'Career Blog and Resume Tips | CVOPTIMIZER',
    description: 'Read resume tips, ATS guidance, job search advice, and career articles from CVOPTIMIZER.',
    url: '/blog',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Career Blog and Resume Tips | CVOPTIMIZER',
    description: 'Read resume tips, ATS guidance, job search advice, and career articles from CVOPTIMIZER.',
  },
}

export default async function BlogPage() {
  if (!(await isBuiltInPageEnabled('blog'))) {
    notFound()
  }

  return <BlogPageClient />
}
