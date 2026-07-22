'use client'

import { useEffect } from 'react'

interface BlogViewTrackerProps {
  blogId: string
}

function getLocalDateKey() {
  const today = new Date()
  const year = today.getFullYear()
  const month = `${today.getMonth() + 1}`.padStart(2, '0')
  const day = `${today.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function BlogViewTracker({ blogId }: BlogViewTrackerProps) {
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
      .then((response) => {
        if (!response.ok) {
          throw new Error('Unable to record blog view.')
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
  }, [blogId])

  return null
}
