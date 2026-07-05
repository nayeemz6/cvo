import { MetadataRoute } from 'next';
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server';
import { getBuiltInPageVisibility } from '@/lib/page-visibility';
import { mapManualJobRecord } from '@/lib/manual-jobs';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://cvoptimizer.com';
  const builtInVisibility = await getBuiltInPageVisibility();
  type SitemapPageRecord = {
    id: string
    slug?: string
    enabled?: boolean
    updatedAt?: { toDate?: () => Date }
  }

  // Static routes
  const staticRoutes: MetadataRoute.Sitemap = [
    builtInVisibility.home !== false
      ? {
          url: `${baseUrl}`,
          changeFrequency: 'daily',
          priority: 1,
        }
      : null,
    builtInVisibility.cvoptimizer !== false
      ? {
          url: `${baseUrl}/cvoptimizer`,
          changeFrequency: 'weekly',
          priority: 0.9,
        }
      : null,
    builtInVisibility['ats-checker'] !== false
      ? {
          url: `${baseUrl}/ats-checker`,
          changeFrequency: 'weekly',
          priority: 0.8,
        }
      : null,
    builtInVisibility.jobs !== false
      ? {
          url: `${baseUrl}/jobs`,
          changeFrequency: 'daily',
          priority: 0.9,
        }
      : null,
    builtInVisibility.blog !== false
      ? {
          url: `${baseUrl}/blog`,
          changeFrequency: 'daily',
          priority: 0.8,
        }
      : null,
    builtInVisibility.about !== false
      ? {
          url: `${baseUrl}/about`,
          changeFrequency: 'monthly',
          priority: 0.5,
        }
      : null,
    builtInVisibility.contact !== false
      ? {
          url: `${baseUrl}/contact`,
          changeFrequency: 'monthly',
          priority: 0.5,
        }
      : null,
  ].filter(Boolean) as MetadataRoute.Sitemap;

  try {
    const db = getFirebaseAdminDb();

    // Dynamic routes from jobs
    const jobsSnapshot = builtInVisibility.jobs !== false ? await db.collection('jobs').get() : null;
    const jobRoutes: MetadataRoute.Sitemap = jobsSnapshot
      ? jobsSnapshot.docs
          .map((doc) => mapManualJobRecord(doc.id, doc.data() as Record<string, unknown>))
          .filter((job) => job.status === 'published' && Boolean(job.slug))
          .map((job) => ({
            url: `${baseUrl}/jobs/${job.slug}`,
            ...(job.updatedAt || job.publishedAt || job.createdAt
              ? { lastModified: new Date(job.updatedAt || job.publishedAt || job.createdAt!) }
              : {}),
            changeFrequency: 'weekly' as const,
            priority: 0.7,
          }))
      : [];

    // Dynamic routes from blogs
    const blogsSnapshot = builtInVisibility.blog !== false ? await db.collection('blogs').get() : null;
    const blogRoutes: MetadataRoute.Sitemap = blogsSnapshot
      ? blogsSnapshot.docs
          .filter((doc) => doc.data().status !== 'draft')
          .map((doc) => ({
            url: `${baseUrl}/blog/${doc.data().slug}`,
            ...(doc.data().updatedAt?.toDate?.() || doc.data().createdAt?.toDate?.()
              ? { lastModified: doc.data().updatedAt?.toDate?.() || doc.data().createdAt?.toDate?.() }
              : {}),
            changeFrequency: 'weekly' as const,
            priority: 0.6,
          }))
      : [];

    const pagesSnapshot = await db.collection('pages').get();
    const customPageRoutes: MetadataRoute.Sitemap = pagesSnapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }) as SitemapPageRecord)
      .filter((page) => page.slug && page.enabled !== false)
      .map((page) => {
        const slug = String(page.slug)
        const path = slug === 'privacy' || slug === 'terms' ? `/${slug}` : `/pages/${slug}`

        return {
          url: `${baseUrl}${path}`,
          ...(page.updatedAt?.toDate?.() ? { lastModified: page.updatedAt.toDate() } : {}),
          changeFrequency: 'monthly' as const,
          priority: slug === 'privacy' || slug === 'terms' ? 0.3 : 0.5,
        }
      })

    return [...staticRoutes, ...jobRoutes, ...blogRoutes, ...customPageRoutes];
  } catch (error) {
    console.error('Error generating sitemap:', error);
    return staticRoutes;
  }
}
