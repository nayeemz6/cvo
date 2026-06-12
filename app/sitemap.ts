import { MetadataRoute } from 'next';
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server';
import { getBuiltInPageVisibility } from '@/lib/page-visibility';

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
          lastModified: new Date(),
          changeFrequency: 'daily',
          priority: 1,
        }
      : null,
    builtInVisibility.cvoptimizer !== false
      ? {
          url: `${baseUrl}/cvoptimizer`,
          lastModified: new Date(),
          changeFrequency: 'weekly',
          priority: 0.9,
        }
      : null,
    builtInVisibility['ats-checker'] !== false
      ? {
          url: `${baseUrl}/ats-checker`,
          lastModified: new Date(),
          changeFrequency: 'weekly',
          priority: 0.8,
        }
      : null,
    builtInVisibility.jobs !== false
      ? {
          url: `${baseUrl}/jobs`,
          lastModified: new Date(),
          changeFrequency: 'daily',
          priority: 0.9,
        }
      : null,
    builtInVisibility.blog !== false
      ? {
          url: `${baseUrl}/blog`,
          lastModified: new Date(),
          changeFrequency: 'daily',
          priority: 0.8,
        }
      : null,
    builtInVisibility.about !== false
      ? {
          url: `${baseUrl}/about`,
          lastModified: new Date(),
          changeFrequency: 'monthly',
          priority: 0.5,
        }
      : null,
    builtInVisibility.contact !== false
      ? {
          url: `${baseUrl}/contact`,
          lastModified: new Date(),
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
      ? jobsSnapshot.docs.map((doc) => ({
          url: `${baseUrl}/jobs/${doc.data().slug}`,
          lastModified: doc.data().updatedAt?.toDate?.() || new Date(),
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
            lastModified: doc.data().updatedAt?.toDate?.() || new Date(),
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
          lastModified: page.updatedAt?.toDate?.() || new Date(),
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
