interface Step {
  number: string
  title: string
  description: string
}

interface HowItWorksData {
  heading: string
  subheading: string
  steps: Step[]
}

export function HowItWorks({ data }: { data: HowItWorksData }) {
  return (
    <section className="py-20 md:py-32 px-4 sm:px-6 lg:px-8 bg-muted/50">
      <div className="max-w-7xl mx-auto">
        {/* Heading */}
        <div className="text-center mb-16 space-y-4">
          <h2 className="font-serif text-4xl md:text-5xl font-bold text-foreground">
            {data.heading}
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            {data.subheading}
          </p>
        </div>

        {/* Steps */}
        <div className="grid md:grid-cols-3 gap-8 relative">
          {/* Connection line on desktop */}
          <div className="hidden md:block absolute top-24 left-0 right-0 h-0.5 bg-primary/20 -z-10" />

          {data.steps.map((step, idx) => (
            <div key={idx} className="relative">
              {/* Step number background */}
              <div className="absolute -top-8 left-0 text-7xl font-bold text-primary/10 pointer-events-none">
                {step.number}
              </div>

              {/* Content */}
              <div className="bg-card rounded-lg p-8 space-y-4 relative z-10">
                {/* Number badge */}
                <div className="w-12 h-12 rounded-full bg-primary text-white flex items-center justify-center font-bold text-lg">
                  {step.number}
                </div>

                {/* Title */}
                <h3 className="font-serif text-2xl font-bold text-foreground">
                  {step.title}
                </h3>

                {/* Description */}
                <p className="text-muted-foreground leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
