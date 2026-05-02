import { notFound } from 'next/navigation';

import { SitePageContent } from '@/components/site-page-content';
import { isCustomPageEnabled } from '@/lib/page-visibility';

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
