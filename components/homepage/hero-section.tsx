import { Button } from '@/components/ui/button'
import { CheckCircle2, Search, UploadCloud } from 'lucide-react'
import Link from 'next/link'

interface HeroStep {
  number: string
  title: string
  description: string
}

interface HeroData {
  badge: string
  headline: string
  subheadline: string
  trustLine?: string
  proofPoints?: string[]
  steps?: HeroStep[]
  primaryBtnText: string
  primaryBtnLink: string
  secondaryBtnText: string
  secondaryBtnLink: string
}

const fallbackSteps: HeroStep[] = [
  {
    number: '1',
    title: 'Upload your CV',
    description: 'Choose your current CV or upload a file for a quick review before you apply.',
  },
  {
    number: '2',
    title: 'Get your ATS score',
    description: 'See keyword gaps, match quality, formatting risks, and the strongest areas to improve.',
  },
  {
    number: '3',
    title: 'Improve your CV with confidence',
    description: 'Apply editable AI rewrites, review the final version, and download a polished PDF.',
  },
]

function HighlightHeadline({ headline }: { headline: string }) {
  const match = headline.match(/^(.*?)(CV review in 3 steps)(:?)(.*)$/i)

  if (!match) {
    return <>{headline}</>
  }

  return (
    <>
      {match[1]}
      <span className="text-primary">{match[2]}</span>
      {match[3]}
      {match[4]}
    </>
  )
}

function HeroIllustration() {
  return (
    <div className="relative mx-auto aspect-[1.28] w-full max-w-[560px] overflow-hidden rounded-[1.35rem] border border-border/70 bg-primary/8 shadow-sm">
      <div className="absolute inset-x-0 top-0 h-12 bg-primary/15" />
      <div className="absolute left-6 top-4 flex gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-background" />
        <span className="h-2.5 w-2.5 rounded-full bg-background" />
        <span className="h-2.5 w-2.5 rounded-full bg-background" />
      </div>

      <div className="absolute left-[7%] top-[17%] w-[38%] rounded-lg border border-border bg-background p-4 shadow-md">
        <div className="mb-3 h-2 w-20 rounded-full bg-foreground/80" />
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, index) => (
            <div
              key={index}
              className={`h-1.5 rounded-full bg-muted-foreground/25 ${index % 3 === 0 ? 'w-full' : index % 2 === 0 ? 'w-4/5' : 'w-11/12'}`}
            />
          ))}
        </div>
        <div className="mt-4 space-y-2">
          <div className="h-1.5 w-full rounded-full bg-primary/35" />
          <div className="h-1.5 w-3/4 rounded-full bg-primary/25" />
        </div>
      </div>

      <div className="absolute right-[8%] top-[20%] w-[42%] rounded-xl border border-dashed border-primary/45 bg-background p-5 shadow-lg">
        <UploadCloud className="mx-auto h-9 w-9 text-primary" />
        <p className="mt-3 text-center text-sm font-bold text-foreground">Upload CV</p>
        <div className="mx-auto mt-3 h-px w-28 bg-border" />
        <div className="mt-4 rounded-full bg-primary px-4 py-2 text-center text-xs font-bold text-primary-foreground">
          Browse file
        </div>
        <p className="mt-3 text-center text-[10px] leading-4 text-muted-foreground">PDF, DOCX, TXT</p>
      </div>

      <div className="absolute bottom-[13%] left-[12%] flex w-[76%] items-center gap-3 rounded-xl border border-border bg-background/95 p-4 shadow-lg">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Search className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground">ATS review running</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-2/3 rounded-full bg-primary" />
          </div>
        </div>
        <div className="hidden rounded-full border border-border px-3 py-1 text-xs font-bold text-primary sm:block">
          68%
        </div>
      </div>

      <div className="absolute bottom-[4%] right-[8%] flex items-center gap-2 rounded-full bg-background px-3 py-2 text-xs font-bold text-foreground shadow-sm">
        <CheckCircle2 className="h-4 w-4 text-primary" />
        Editable rewrites
      </div>
    </div>
  )
}

export function HeroSection({ data }: { data: HeroData }) {
  const proofPoints =
    Array.isArray(data.proofPoints) && data.proofPoints.length > 0
      ? data.proofPoints.filter(Boolean)
      : ['ATS match score', 'Keyword gaps', 'Editable AI rewrites', 'PDF export']
  const steps =
    Array.isArray(data.steps) && data.steps.length > 0 ? data.steps.filter((step) => step.title.trim()) : fallbackSteps

  return (
    <section className="bg-muted/35 px-4 py-14 sm:px-6 md:py-20 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center border border-border/80 bg-background px-3 py-1 text-[11px] font-semibold tracking-[0.22em] text-primary uppercase">
            {data.badge}
          </div>

          <h1 className="mt-6 font-serif text-4xl font-bold leading-[1.08] text-foreground sm:text-5xl md:text-6xl">
            <HighlightHeadline headline={data.headline} />
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-8 text-muted-foreground sm:text-lg">
            {data.subheadline}
          </p>
        </div>

        <div className="mt-12 grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <HeroIllustration />

          <div className="space-y-0 border-y border-border/80 bg-background">
            {steps.slice(0, 3).map((step, index) => (
              <details key={`${step.number}-${step.title}`} className="group border-b border-border/80 last:border-b-0" open={index === 0}>
                <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-5 marker:hidden sm:px-6">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-border bg-background text-lg font-bold text-muted-foreground group-open:border-primary group-open:text-primary">
                    {step.number || index + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-left text-lg font-bold text-muted-foreground group-open:text-foreground sm:text-xl">
                    {step.title}
                  </span>
                  <span className="text-2xl leading-none text-muted-foreground group-open:hidden">+</span>
                  <span className="hidden text-2xl leading-none text-muted-foreground group-open:block">-</span>
                </summary>
                <div className="pb-6 pl-[4.5rem] pr-4 text-left text-base leading-7 text-foreground sm:pl-[5.25rem] sm:pr-6">
                  {step.description}
                </div>
              </details>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href={data.primaryBtnLink}>
            <Button size="lg" className="min-w-48 rounded-full bg-primary px-8 text-white hover:bg-primary/90">
              {data.primaryBtnText}
            </Button>
          </Link>
          <Link href={data.secondaryBtnLink}>
            <Button size="lg" variant="outline" className="min-w-48 rounded-full border-accent px-8 text-accent hover:bg-accent/8">
              {data.secondaryBtnText}
            </Button>
          </Link>
        </div>

        {data.trustLine ? (
          <p className="mt-4 text-center text-sm font-medium text-muted-foreground">{data.trustLine}</p>
        ) : null}

        <div className="mx-auto mt-7 flex max-w-3xl flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
          {proofPoints.map((point) => (
            <span key={point} className="border border-border/70 bg-background px-3 py-1">
              {point}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
