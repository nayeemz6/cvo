import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Calendar } from 'lucide-react'

interface Blog {
  id: string
  title: string
  content: string
  category: string
  createdAt: any
  slug: string
  featuredImage?: string
  image?: string
}

interface BlogsData {
  heading: string
  subheading: string
  viewAllText: string
  viewAllLink: string
}

export function LatestBlogs({ data, blogs }: { data: BlogsData; blogs: Blog[] }) {
  const getSummary = (blog: Blog) => {
    const rawText = typeof blog.content === 'string' && blog.content.trim().length > 0 ? blog.content : ''
    return rawText ? `${rawText.slice(0, 120)}...` : 'Read the latest advice and insights from CVOPTIMIZER.'
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp) return ''
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp)
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <section className="bg-muted/50 px-4 py-20 sm:px-6 lg:px-8 md:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="mb-16 space-y-4 text-center">
          <h2 className="font-serif text-4xl font-bold text-foreground md:text-5xl">
            {data.heading}
          </h2>
          <p className="mx-auto max-w-2xl text-xl text-muted-foreground">
            {data.subheading}
          </p>
        </div>

        <div className="mb-12 grid gap-8 md:grid-cols-3">
          {blogs.map((blog) => (
            <Link key={blog.id} href={`/blog/${blog.slug}`}>
              <div className="h-full cursor-pointer overflow-hidden rounded-lg border border-border bg-card transition-shadow hover:shadow-lg">
                {blog.featuredImage || blog.image ? (
                  <img
                    src={blog.featuredImage || blog.image}
                    alt={blog.title}
                    className="h-48 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-48 items-center justify-center bg-gradient-to-br from-primary/20 to-primary/5">
                    <div className="font-serif text-4xl font-bold text-primary/40">
                      {blog.title.charAt(0)}
                    </div>
                  </div>
                )}

                <div className="space-y-4 p-6">
                  <div className="inline-block">
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                      {blog.category || 'Career'}
                    </span>
                  </div>

                  <h3 className="line-clamp-2 font-serif text-xl font-bold text-foreground">
                    {blog.title}
                  </h3>

                  <p className="line-clamp-3 text-sm text-muted-foreground">
                    {getSummary(blog)}
                  </p>

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Calendar className="h-4 w-4" />
                      {formatDate(blog.createdAt)}
                    </div>
                    <span className="text-sm font-medium text-primary">Read More</span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>

        <div className="text-center">
          <Link href={data.viewAllLink}>
            <Button size="lg" variant="outline">
              {data.viewAllText}
            </Button>
          </Link>
        </div>
      </div>
    </section>
  )
}
