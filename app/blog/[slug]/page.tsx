import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Calendar, Facebook, Linkedin, Twitter, User } from 'lucide-react'
import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { AdSlot } from '@/components/ads/ad-slot'
import { BlogArticleContent } from '@/components/blog-article-content'
import { BlogViewTracker } from '@/components/blog-view-tracker'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'
import { siteConfig } from '@/lib/seo'
import { getBlogDetailContent } from '@/lib/public-content'

export const revalidate = 300

const formatDate = (timestamp: unknown) => {
  if (!timestamp) return ''
  const date = new Date(timestamp as string | number | Date)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const toIsoDate = (timestamp: unknown) => {
  if (!timestamp) return undefined
  const date = new Date(timestamp as string | number | Date)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

const getMetaDescription = (metaDescription?: string, excerpt?: string) => {
  const savedDescription = metaDescription?.trim() || ''
  const source = savedDescription.length >= 70 ? savedDescription : excerpt?.trim() || savedDescription

  return source.slice(0, 155) || 'Read the latest career advice and job search insights.'
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const { post } = await getBlogDetailContent(slug)

  if (!post) {
    return {
      title: 'Blog Post Not Found | CVOPTIMIZER',
      robots: { index: false, follow: false },
    }
  }

  const title = post.metaTitle || post.title
  const description = getMetaDescription(post.metaDescription, post.excerpt)
  const image = post.featuredImage || post.image || `${siteConfig.url}/og-image.png`
  const canonical = `${siteConfig.url}/blog/${post.slug}`

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      type: 'article',
      url: canonical,
      images: [{ url: image, alt: post.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  }
}

export default async function BlogDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!(await isBuiltInPageEnabled('blog'))) {
    notFound()
  }

  const { slug } = await params
  const { post, relatedPosts, tagRelatedPosts, widgetState } = await getBlogDetailContent(slug)

  const featuredImage = post?.featuredImage || post?.image || ''
  const shareUrl = `${siteConfig.url}/blog/${slug}`
  const shareTitle = post?.metaTitle || post?.title || 'Blog article'
  const blogJsonLd =
    post && ({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: getMetaDescription(post.metaDescription, post.excerpt),
      image: featuredImage ? [featuredImage.startsWith('http') ? featuredImage : `${siteConfig.url}${featuredImage}`] : [`${siteConfig.url}/og-image.png`],
      datePublished: toIsoDate(post.createdAt),
      dateModified: toIsoDate(post.updatedAt) || toIsoDate(post.createdAt),
      author: {
        '@type': 'Person',
        name: post.author || 'CVOPTIMIZER',
      },
      publisher: {
        '@type': 'Organization',
        name: siteConfig.name,
        logo: {
          '@type': 'ImageObject',
          url: `${siteConfig.url}/logo.png`,
        },
      },
      mainEntityOfPage: shareUrl,
      articleSection: post.category || 'Career Tips',
      keywords: post.tags?.join(', '),
    })
  const breadcrumbJsonLd =
    post && ({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: siteConfig.url,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Blog',
          item: `${siteConfig.url}/blog`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: post.title,
          item: shareUrl,
        },
      ],
    })

  return (
    <>
      {post && (
        <>
          <BlogViewTracker blogId={post.id} blogSlug={post.slug} />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(blogJsonLd) }}
          />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
          />
        </>
      )}
      <HeaderDynamic />

      <main className="flex-1">
        <section className="bg-background border-b border-border py-12">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            {post ? (
              <>
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/20">
                  {post.category || 'Career Tips'}
                </Badge>
                <h1 className="font-serif text-4xl font-bold text-foreground mb-4">{post.title}</h1>
                <div className="flex flex-wrap gap-4 text-muted-foreground">
                  {post.author && (
                    <div className="flex items-center gap-1">
                      <User className="w-4 h-4" />
                      <span>{post.author}</span>
                    </div>
                  )}
                  {Boolean(post.createdAt) && (
                    <div className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      <span>{formatDate(post.createdAt)}</span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/20">Blog</Badge>
                <h1 className="font-serif text-4xl font-bold text-foreground mb-4">Post not found</h1>
                <p className="text-muted-foreground">
                  The article you are looking for is unavailable or may have been removed.
                </p>
              </>
            )}
          </div>
        </section>

        <section className="bg-muted py-4 border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="blog-detail-after-intro" />
          </div>
        </section>

        {featuredImage && post && (
          <section className="border-b border-border bg-background py-6 sm:py-8">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
              <figure className="overflow-hidden rounded-2xl border border-border bg-muted/30 shadow-sm sm:rounded-3xl">
                <img
                  src={featuredImage}
                  alt={post.featuredImageAlt || post.title}
                  className="h-auto w-full object-contain sm:h-[340px] sm:object-cover lg:h-[460px]"
                />
                {post.featuredImageCaption ? (
                  <figcaption className="border-t border-border bg-card px-5 py-3 text-sm text-muted-foreground">
                    {post.featuredImageCaption}
                  </figcaption>
                ) : null}
              </figure>
            </div>
          </section>
        )}

        <section className="py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            {post ? (
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div className="lg:col-span-8 xl:col-span-9">
                  <BlogArticleContent
                    excerptLabel={post.excerptLabel}
                    excerpt={post.excerpt}
                    content={post.content}
                  />

                  <Card className="p-8 mt-12 bg-primary/5">
                    <h3 className="font-serif text-xl font-bold text-foreground mb-2">
                      Ready to optimize your CV?
                    </h3>
                    <p className="text-muted-foreground mb-4">
                      Use our CV Optimizer to strengthen your resume, improve ATS compatibility, and
                      apply with more confidence.
                    </p>
                    <Button asChild className="gap-2">
                      <Link href="/cvoptimizer">Start Optimizing</Link>
                    </Button>
                  </Card>

                  <div className="flex items-center gap-4 py-6 mt-10 border-t border-b border-border">
                    <span className="text-foreground font-semibold">Share this article:</span>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`} target="_blank">
                          <Twitter className="w-4 h-4 mr-2" />
                          Twitter
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`} target="_blank">
                          <Linkedin className="w-4 h-4 mr-2" />
                          LinkedIn
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank">
                          <Facebook className="w-4 h-4 mr-2" />
                          Facebook
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>

                <aside className="space-y-6 lg:col-span-4 xl:col-span-3">
                  <AdSlot slotName="blog-detail-sidebar-top" />

                  {widgetState['blog-detail-related-category'] && relatedPosts.length > 0 && (
                    <Card className="p-6">
                      <h3 className="font-serif font-bold text-foreground mb-4">
                        More in {post.category || 'this category'}
                      </h3>
                      <div className="space-y-3">
                        {relatedPosts.map((article) => (
                          <Link
                            key={article.id}
                            href={`/blog/${article.slug}`}
                            className="block rounded-lg p-3 transition hover:bg-secondary"
                          >
                            <p className="font-semibold text-foreground text-sm">{article.title}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {article.category || 'Career Tips'}
                            </p>
                          </Link>
                        ))}
                      </div>
                    </Card>
                  )}

                  <AdSlot slotName="blog-detail-sidebar-mid" />

                  {widgetState['blog-detail-related-tags'] &&
                    (post.tags?.length || tagRelatedPosts.length > 0) && (
                      <Card className="p-6">
                        <h3 className="font-serif font-bold text-foreground mb-4">
                          Related by Tags
                        </h3>

                        {post.tags && post.tags.length > 0 && (
                          <div className="mb-4 flex flex-wrap gap-2">
                            {post.tags.map((tag) => (
                              <Badge key={tag} variant="outline">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {tagRelatedPosts.length > 0 ? (
                          <div className="space-y-3">
                            {tagRelatedPosts.map((article) => (
                              <Link
                                key={article.id}
                                href={`/blog/${article.slug}`}
                                className="block rounded-lg p-3 transition hover:bg-secondary"
                              >
                                <p className="font-semibold text-foreground text-sm">{article.title}</p>
                                <p className="text-xs text-muted-foreground mt-1">
                                  {(article.tags || []).slice(0, 2).join(', ') || 'Matching tags'}
                                </p>
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            No tag-based matches yet for this article.
                          </p>
                        )}
                      </Card>
                    )}

                  <AdSlot slotName="blog-detail-sidebar-bottom" />
                </aside>
              </div>
            ) : (
              <div className="py-8">
                <Button asChild variant="outline">
                  <Link href="/blog">Back to Blog</Link>
                </Button>
              </div>
            )}
          </div>
        </section>

        <section className="bg-muted py-4 border-t border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="blog-detail-end" />
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}
