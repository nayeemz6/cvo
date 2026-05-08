'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { RefreshCcw } from 'lucide-react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="en">
      <body className="bg-background text-foreground">
        <main className="mx-auto flex min-h-screen max-w-3xl items-center px-4 py-16 sm:px-6 lg:px-8">
          <div className="w-full rounded-2xl border border-border bg-card p-8 shadow-sm">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
              Temporary Page Issue
            </p>
            <h1 className="mt-4 font-serif text-4xl font-bold">
              This section is not available right now
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">
              Please try again, or continue to another part of the site.
            </p>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
              >
                <RefreshCcw className="mr-2 h-4 w-4" />
                Try Again
              </button>
              <Link
                href="/"
                className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium transition hover:bg-muted"
              >
                Go Home
              </Link>
              <Link
                href="/jobs"
                className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium transition hover:bg-muted"
              >
                Browse Jobs
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  )
}
