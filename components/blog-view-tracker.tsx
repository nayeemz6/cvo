'use client'

import { useEffect } from 'react'

interface BlogViewTrackerProps {
  blogId: string
  blogSlug: string
}

interface BlogViewResponse {
  recorded?: boolean
}

function getLocalDateKey() {
  const today = new Date()
  const year = today.getFullYear()
  const month = `${today.getMonth() + 1}`.padStart(2, '0')
  const day = `${today.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

function recordGoogleAnalyticsView(blogId: string, blogSlug: string) {
  const analyticsWindow = window as typeof window & {
    gtag?: (...args: unknown[]) => void
  }

  analyticsWindow.gtag?.('event', 'blog_article_view', {
    blog_id: blogId,
    blog_slug: blogSlug,
    page_path: window.location.pathname,
  })
}

export function BlogViewTracker({ blogId, blogSlug }: BlogViewTrackerProps) {
  useEffect(() => {
    const storageKey = `cvoptimizer-blog-view:${blogId}:${getLocalDateKey()}`

    try {
      if (window.localStorage.getItem(storageKey)) {
        return
      }

      window.localStorage.setItem(storageKey, 'pending')
    } catch {
      // Private browsing or blocked storage should not prevent the article from loading.
    }

    void fetch(`/api/public/blogs/${encodeURIComponent(blogId)}/view`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'content-type': 'application/json',
      },
      body: '{}',
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('Unable to record blog view.')
        }

        const result = (await response.json()) as BlogViewResponse

        if (result.recorded) {
          recordGoogleAnalyticsView(blogId, blogSlug)
        }

        try {
          window.localStorage.setItem(storageKey, 'recorded')
        } catch {
          // The view was recorded even if browser storage is unavailable.
        }
      })
      .catch(() => {
        try {
          window.localStorage.removeItem(storageKey)
        } catch {
          // Ignore storage failures; analytics must never interrupt the article.
        }
      })
  }, [blogId, blogSlug])

  return null
}
