import { Button } from '@/components/ui/button'
import Link from 'next/link'

interface HeroData {
  badge: string
  headline: string
  subheadline: string
  trustLine?: string
  proofPoints?: string[]
  primaryBtnText: string
  primaryBtnLink: string
  secondaryBtnText: string
  secondaryBtnLink: string
}

export function HeroSection({ data }: { data: HeroData }) {
  const proofPoints =
    Array.isArray(data.proofPoints) && data.proofPoints.length > 0
      ? data.proofPoints.filter(Boolean)
      : ['ATS match score', 'Keyword gaps', 'Editable AI rewrites', 'PDF export']

  return (
    <section className="px-4 py-14 sm:px-6 md:py-20 lg:px-8">
      <div className="mx-auto max-w-4xl border-y border-border/70 py-12 md:py-16">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center border border-border/80 px-3 py-1 text-[11px] font-semibold tracking-[0.22em] text-primary uppercase">
            {data.badge}
          </div>

          <h1 className="mt-6 font-serif text-4xl font-bold leading-[1.08] text-foreground sm:text-5xl md:text-6xl">
            {data.headline}
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-8 text-muted-foreground sm:text-lg">
            {data.subheadline}
          </p>

          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href={data.primaryBtnLink}>
              <Button size="lg" className="min-w-44 rounded-none bg-primary px-8 text-white hover:bg-primary/90">
                {data.primaryBtnText}
              </Button>
            </Link>
            <Link href={data.secondaryBtnLink}>
              <Button size="lg" variant="outline" className="min-w-44 rounded-none border-accent px-8 text-accent hover:bg-accent/8">
                {data.secondaryBtnText}
              </Button>
            </Link>
          </div>

          {data.trustLine ? (
            <p className="mt-4 text-sm font-medium text-muted-foreground">{data.trustLine}</p>
          ) : null}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
            {proofPoints.map((point) => (
              <span key={point} className="border border-border/70 px-3 py-1">
                {point}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
