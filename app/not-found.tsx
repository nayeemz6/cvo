import Link from 'next/link'
import { Compass, Home, Search } from 'lucide-react'

import { AdSlot } from '@/components/ads/ad-slot'
import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function NotFound() {
  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-14">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
                Page Not Found
              </p>
              <h1 className="mt-4 font-serif text-4xl font-bold text-foreground sm:text-5xl">
                This page is not available right now
              </h1>
              <p className="mt-4 text-lg text-muted-foreground">
                The link may be outdated, or the page may have moved. You can continue browsing
                the site from the options below.
              </p>
            </div>
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-5xl space-y-8 px-4 sm:px-6 lg:px-8">
            <Card className="grid gap-4 p-6 sm:grid-cols-3">
              <Link href="/" className="rounded-xl border border-border p-5 transition hover:border-primary/40 hover:bg-muted/40">
                <Home className="h-6 w-6 text-primary" />
                <h2 className="mt-4 font-semibold text-foreground">Go Home</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Return to the homepage and continue exploring the site.
                </p>
              </Link>

              <Link href="/jobs" className="rounded-xl border border-border p-5 transition hover:border-primary/40 hover:bg-muted/40">
                <Search className="h-6 w-6 text-primary" />
                <h2 className="mt-4 font-semibold text-foreground">Browse Jobs</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Check the latest jobs, categories, and featured opportunities.
                </p>
              </Link>

              <Link href="/cvoptimizer" className="rounded-xl border border-border p-5 transition hover:border-primary/40 hover:bg-muted/40">
                <Compass className="h-6 w-6 text-primary" />
                <h2 className="mt-4 font-semibold text-foreground">Use CV Tools</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Head to CV Optimizer, Build CV, or ATS Checker from the main tools page.
                </p>
              </Link>
            </Card>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button asChild>
                <Link href="/">Back to Homepage</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/jobs">Open Jobs</Link>
              </Button>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <AdSlot slotName="not-found-inline" />
            </div>
          </div>
        </section>
      </main>

      <FooterDynamic />
    </>
  )
}
