import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { BUILT_IN_PAGES, getDefaultBuiltInPageVisibility, type BuiltInPageId, type BuiltInPageVisibility } from '@/lib/page-visibility-config'

type PageVisibilityDocument = {
  builtIn?: Partial<BuiltInPageVisibility>
}

export type CustomPageRecord = {
  id: string
  title?: string
  slug?: string
  content?: string
  metaTitle?: string
  metaDescription?: string
  enabled?: boolean
  updatedAt?: unknown
}

const getCachedBuiltInPageVisibility = unstable_cache(async (): Promise<BuiltInPageVisibility> => {
  const defaults = getDefaultBuiltInPageVisibility()

  try {
    const snapshot = await getFirebaseAdminDb().collection('site_config').doc('page_visibility').get()

    if (!snapshot.exists) {
      return defaults
    }

    const data = snapshot.data() as PageVisibilityDocument | undefined
    return {
      ...defaults,
      ...(data?.builtIn || {}),
    }
  } catch (error) {
    console.error('Failed to load built-in page visibility:', error)
    return defaults
  }
}, ['built-in-page-visibility'], { revalidate: 60 })

export async function getBuiltInPageVisibility(): Promise<BuiltInPageVisibility> {
  return getCachedBuiltInPageVisibility()
}

export async function isBuiltInPageEnabled(pageId: BuiltInPageId) {
  const visibility = await getBuiltInPageVisibility()
  return visibility[pageId] !== false
}

export const getCustomPageBySlug = cache(async (slug: string) => {
  const snapshot = await getFirebaseAdminDb()
    .collection('pages')
    .where('slug', '==', slug)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const pageDoc = snapshot.docs[0]
  return {
    id: pageDoc.id,
    ...(pageDoc.data() as Omit<CustomPageRecord, 'id'>),
  } satisfies CustomPageRecord
})

export async function isCustomPageEnabled(slug: string) {
  const page = await getCustomPageBySlug(slug)

  if (!page) {
    return false
  }

  return page.enabled !== false
}

const getCachedEnabledCustomFooterPages = unstable_cache(async () => {
  const snapshot = await getFirebaseAdminDb().collection('pages').get()

  return snapshot.docs
    .map((pageDoc) => ({
      id: pageDoc.id,
      ...(pageDoc.data() as Omit<CustomPageRecord, 'id'>),
    }))
    .filter((page) => page.title && page.slug && page.enabled !== false)
    .sort((a, b) => String(a.title).localeCompare(String(b.title)))
}, ['enabled-custom-footer-pages'], { revalidate: 60 })

export async function getEnabledCustomFooterPages() {
  return getCachedEnabledCustomFooterPages()
}

export async function getPublicPageVisibilityPayload() {
  const builtIn = await getBuiltInPageVisibility()

  return {
    builtIn,
    builtInPages: BUILT_IN_PAGES.map((page) => ({
      ...page,
      enabled: builtIn[page.id] !== false,
    })),
  }
}
