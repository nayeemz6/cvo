import { Bot, CheckSquare, Gem, PhoneCall, Puzzle, ThumbsUp } from 'lucide-react'
import Link from 'next/link'

interface AtsAnalysisItem {
  icon: string
  title: string
  description: string
}

interface AtsAnalysisData {
  heading: string
  buttonText: string
  buttonLink: string
  items: AtsAnalysisItem[]
}

const iconMap: Record<string, React.ReactNode> = {
  Bot: <Bot className="h-6 w-6" />,
  Gem: <Gem className="h-6 w-6" />,
  Puzzle: <Puzzle className="h-6 w-6" />,
  CheckSquare: <CheckSquare className="h-6 w-6" />,
  ThumbsUp: <ThumbsUp className="h-6 w-6" />,
  PhoneCall: <PhoneCall className="h-6 w-6" />,
}

const colorClasses = [
  'bg-emerald-50 text-emerald-700 shadow-emerald-100',
  'bg-rose-50 text-rose-700 shadow-rose-100',
  'bg-amber-50 text-amber-700 shadow-amber-100',
  'bg-indigo-50 text-indigo-700 shadow-indigo-100',
  'bg-sky-50 text-sky-700 shadow-sky-100',
  'bg-teal-50 text-teal-700 shadow-teal-100',
]

export function AtsAnalysisSection({ data }: { data: AtsAnalysisData }) {
  const items = data.items.filter((item) => item.title.trim())

  if (items.length === 0) {
    return null
  }

  return (
    <section className="bg-background px-4 py-16 sm:px-6 md:py-24 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-4xl text-center">
          <h2 className="font-serif text-3xl font-bold leading-tight text-foreground sm:text-4xl md:text-5xl">
            {data.heading}
          </h2>
        </div>

        <div className="mx-auto mt-14 grid max-w-6xl gap-x-16 gap-y-11 md:grid-cols-2">
          {items.map((item, index) => (
            <article key={`${item.title}-${index}`} className="grid grid-cols-[4rem_1fr] gap-4 sm:gap-6">
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-xl shadow-lg ${colorClasses[index % colorClasses.length]}`}
              >
                {iconMap[item.icon] || <CheckSquare className="h-6 w-6" />}
              </div>
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-foreground">{item.title}</h3>
                <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">{item.description}</p>
              </div>
            </article>
          ))}
        </div>

        {data.buttonText && data.buttonLink ? (
          <div className="mt-14 flex justify-center">
            <Link
              href={data.buttonLink}
              className="rounded-full bg-primary px-10 py-3 text-base font-bold text-primary-foreground transition hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
            >
              {data.buttonText}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  )
}
