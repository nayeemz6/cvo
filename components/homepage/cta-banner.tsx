import { Button } from '@/components/ui/button'
import Link from 'next/link'

interface CTAData {
  heading: string
  subheading: string
  primaryBtnText: string
  primaryBtnLink: string
  secondaryBtnText: string
  secondaryBtnLink: string
  backgroundColor?: string
}

export function CTABanner({ data }: { data: CTAData }) {
  return (
    <section className="relative overflow-hidden px-4 py-20 text-white sm:px-6 lg:px-8 md:py-32">
      <div className="absolute inset-0 bg-[linear-gradient(135deg,_#111111_0%,_#111111_58%,_#009639_58%,_#009639_100%)]" />
      <div className="absolute left-0 top-0 h-full w-40 bg-[linear-gradient(135deg,_#CE1126_0%,_#CE1126_72%,_transparent_72%)] sm:w-56 md:w-72" />
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      />

      <div className="max-w-4xl mx-auto text-center relative z-10 space-y-8">
        {/* Heading */}
        <h2 className="font-serif text-4xl md:text-5xl font-bold leading-tight">
          {data.heading}
        </h2>

        {/* Subheading */}
        <p className="text-lg md:text-xl text-white/90 leading-relaxed">
          {data.subheading}
        </p>

        {/* Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
          <Link href={data.primaryBtnLink}>
            <Button size="lg" className="bg-accent text-white hover:bg-accent/90 border border-white/10">
              {data.primaryBtnText}
            </Button>
          </Link>
          <Link href={data.secondaryBtnLink}>
            <Button size="lg" variant="outline" className="border-white/70 bg-white/5 text-white hover:bg-white/12">
              {data.secondaryBtnText}
            </Button>
          </Link>
        </div>
      </div>
    </section>
  )
}
