'use client'

import Link from 'next/link'
import { XCircle } from 'lucide-react'

import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function BillingCancelPage() {
  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-14">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
                Billing Cancelled
              </p>
              <h1 className="mt-4 font-serif text-4xl font-bold text-foreground sm:text-5xl">
                Checkout was not completed
              </h1>
              <p className="mt-4 text-lg text-muted-foreground">
                No payment was taken from this flow. You can return to the site and try again whenever you want.
              </p>
            </div>
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <Card className="p-8 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-700">
                <XCircle className="h-7 w-7" />
              </div>

              <div className="space-y-3">
                <h2 className="text-2xl font-semibold text-foreground">You can restart checkout later</h2>
                <p className="text-sm text-muted-foreground">
                  If you cancelled intentionally, no further action is needed. If not, return to the app and start checkout again.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button asChild>
                  <Link href="/">Back Home</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/profile">Open Profile</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/premium">Premium Info</Link>
                </Button>
              </div>
            </Card>
          </div>
        </section>
      </main>

      <FooterDynamic />
    </>
  )
}
