'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { RefreshCcw, ShieldAlert } from 'lucide-react'

import { AdSlot } from '@/components/ads/ad-slot'
import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function Error({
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
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-14">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
              Something Interrupted This Page
            </p>
            <h1 className="mt-4 font-serif text-4xl font-bold text-foreground sm:text-5xl">
              We could not finish loading this page
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">
              Please try again, or continue to another section of the site.
            </p>
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
            <Card className="space-y-5 p-6">
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-primary/10 p-3 text-primary">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-semibold text-foreground">Try again or continue browsing</h2>
                  <p className="text-sm text-muted-foreground">
                    This usually clears up after a refresh or by opening another page.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                <Button type="button" onClick={reset}>
                  <RefreshCcw className="mr-2 h-4 w-4" />
                  Try Again
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">Go Home</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/jobs">Browse Jobs</Link>
                </Button>
              </div>
            </Card>

            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <AdSlot slotName="error-inline" />
            </div>
          </div>
        </section>
      </main>

      <FooterDynamic />
    </>
  )
}
