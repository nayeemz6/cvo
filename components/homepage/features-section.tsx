import { FileText, CheckCircle, Briefcase, ArrowRight } from 'lucide-react'
import Link from 'next/link'

interface FeatureItem {
  icon: string
  title: string
  description: string
  link: string
  linkText: string
}

interface FeaturesData {
  heading: string
  subheading: string
  items: FeatureItem[]
}

const iconMap: Record<string, React.ReactNode> = {
  FileText: <FileText className="w-12 h-12" />,
  CheckCircle: <CheckCircle className="w-12 h-12" />,
  Briefcase: <Briefcase className="w-12 h-12" />,
}

export function FeaturesSection({ data }: { data: FeaturesData }) {
  return (
    <section className="py-20 md:py-32 px-4 sm:px-6 lg:px-8">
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

        {/* Features Grid */}
        <div className="grid md:grid-cols-3 gap-8">
          {data.items.map((feature, idx) => (
            <Link key={idx} href={feature.link}>
              <div className="h-full bg-card border border-border rounded-xl p-8 hover:shadow-lg hover:border-primary/50 transition-all group cursor-pointer">
                {/* Icon */}
                <div className="text-primary mb-6 group-hover:scale-110 transition-transform">
                  {iconMap[feature.icon] || <FileText className="w-12 h-12" />}
                </div>

                {/* Title */}
                <h3 className="font-serif text-2xl font-bold text-foreground mb-3">
                  {feature.title}
                </h3>

                {/* Description */}
                <p className="text-muted-foreground mb-6">
                  {feature.description}
                </p>

                {/* Link */}
                <div className="flex items-center text-primary font-medium group-hover:gap-2 transition-all">
                  {feature.linkText}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
