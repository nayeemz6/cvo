interface StatItem {
  value: string
  label: string
}

interface StatsData {
  items: StatItem[]
}

export function StatsBar({ data }: { data: StatsData }) {
  return (
    <section className="bg-foreground text-background py-16 px-4 sm:px-6 lg:px-8 relative">
      {/* Accent line on top */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-primary" />

      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          {data.items.map((stat, idx) => (
            <div key={idx} className="space-y-2">
              <div className="text-4xl md:text-5xl font-bold text-primary">
                {stat.value}
              </div>
              <div className="text-sm md:text-base text-background/80">
                {stat.label}
              </div>
              {/* Vertical divider on desktop */}
              {idx < data.items.length - 1 && (
                <div className="hidden md:block absolute right-0 top-1/4 bottom-1/4 w-px bg-background/20" />
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
