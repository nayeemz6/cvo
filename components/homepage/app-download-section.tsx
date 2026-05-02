'use client'

import Link from 'next/link'
import { Apple } from 'lucide-react'

import { Card } from '@/components/ui/card'

interface AppDownloadData {
  visible?: boolean
  heading?: string
  subheading?: string
  playStoreEnabled?: boolean
  playStoreLink?: string
  appStoreEnabled?: boolean
  appStoreLink?: string
}

function StoreButton({
  href,
  label,
  sublabel,
  icon,
  disabled = false,
}: {
  href: string
  label: string
  sublabel: string
  icon: React.ReactNode
  disabled?: boolean
}) {
  const className = `inline-flex min-w-[300px] items-center gap-4 rounded-[1.6rem] border border-black bg-black px-6 py-4 text-left text-white transition ${
    disabled ? 'cursor-not-allowed bg-black text-white' : 'hover:bg-black'
  }`

  const content = (
    <>
      <div className="flex h-14 w-14 items-center justify-center">{icon}</div>
      <div>
        <div className="text-[11px] font-semibold uppercase leading-none tracking-[0.16em] text-white/80">
          {sublabel}
        </div>
        <div className="mt-1 text-3xl font-semibold leading-none text-white">{label}</div>
      </div>
    </>
  )

  if (disabled) {
    return (
      <div className={className} aria-disabled="true">
        {content}
      </div>
    )
  }

  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {content}
    </Link>
  )
}

function GooglePlayBadge() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" aria-hidden="true">
      <path d="M3.2 2.5L13.7 13 3.2 23.5c-.3-.2-.5-.6-.5-1V3c0-.4.2-.8.5-1z" fill="#00c4ff" />
      <path d="M16.8 16.1L6.1 22.3c-.6.4-1.4.4-1.9 0L14.8 11.7l2 4.4z" fill="#00d26a" />
      <path d="M16.8 7.9l-2 4.4L4.2 1.7c.6-.4 1.3-.4 1.9 0l10.7 6.2z" fill="#ffd23f" />
      <path d="M21.1 10.4c.9.5.9 1.8 0 2.3l-4.3 2.5L14.4 12l2.4-3.2 4.3 2.6z" fill="#ff5a52" />
    </svg>
  )
}

export function AppDownloadSection({ data }: { data: AppDownloadData }) {
  const hasAnyStoreEnabled = Boolean(data.playStoreEnabled || data.appStoreEnabled)

  if (!data.visible || !hasAnyStoreEnabled) {
    return null
  }

  return (
    <section className="border-y border-border bg-background py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Card className="overflow-hidden border-border bg-background p-8 shadow-none sm:p-10">
          <div className="grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center">
            <div>
              <div className="mb-4 inline-flex rounded-full border border-primary/15 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                Mobile App
              </div>
              <h2 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
                {data.heading || 'Download the CVOPTIMIZER app'}
              </h2>
              <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
                {data.subheading ||
                  'Take your job search with you. Download the CVOPTIMIZER app to browse jobs, improve your CV, and stay ready wherever you are.'}
              </p>
            </div>

            <div className="flex flex-col gap-4 lg:items-end">
              {data.playStoreEnabled && (
                <StoreButton
                  href={data.playStoreLink || '#'}
                  disabled={!data.playStoreLink}
                  sublabel="GET IT ON"
                  label="Google Play"
                  icon={<GooglePlayBadge />}
                />
              )}

              {data.appStoreEnabled && (
                <StoreButton
                  href={data.appStoreLink || '#'}
                  disabled={!data.appStoreLink}
                  sublabel="Download on the"
                  label="App Store"
                  icon={<Apple className="h-11 w-11" strokeWidth={2.1} />}
                />
              )}
            </div>
          </div>
        </Card>
      </div>
    </section>
  )
}
