'use client'

import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { Calendar, User, ArrowRight } from 'lucide-react'
import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { collection, query, getDocs } from 'firebase/firestore'
import { AdSlot } from '@/components/ads/ad-slot'

interface BlogPost {
  id: string
  title: string
  slug: string
  excerpt: string
  author: string
  category: string
  createdAt: any
  featured: boolean
  featuredImage?: string
  image?: string
  status?: 'draft' | 'published'
}

const isPublicBlogPost = (post: BlogPost) => post.status !== 'draft'

export function BlogPageClient() {
  const [blogs, setBlogs] = useState<BlogPost[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchBlogs = async () => {
      try {
        const q = query(collection(db, 'blogs'))
        const querySnapshot = await getDocs(q)
        const blogsData: BlogPost[] = []
        const categorySet = new Set<string>(['All'])

        querySnapshot.forEach((doc) => {
          const blog = {
            id: doc.id,
            ...doc.data(),
          } as BlogPost

          if (isPublicBlogPost(blog)) {
            blogsData.push(blog)
            if (blog.category) categorySet.add(blog.category)
          }
        })

        blogsData.sort((a, b) => b.createdAt?.toDate?.().getTime?.() - a.createdAt?.toDate?.().getTime?.())
        setBlogs(blogsData)
        setCategories(Array.from(categorySet).sort())
      } catch (error) {
        console.error('Error fetching blogs:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchBlogs()
  }, [])

  const filteredPosts =
    selectedCategory === 'All'
      ? blogs
      : blogs.filter((post) => post.category === selectedCategory)

  const featuredPost = filteredPosts.find((post) => post.featured)
  const otherPosts = filteredPosts.filter((post) => !post.featured)
  const targetVisiblePostsBeforeInline = 3
  const featuredPostCount = featuredPost ? 1 : 0
  const inlineInsertIndex =
    otherPosts.length > 0
      ? Math.max(
          0,
          Math.min(targetVisiblePostsBeforeInline - featuredPostCount - 1, otherPosts.length - 1)
        )
      : -1
  const showInlineSlotAfterFeaturedOnly = Boolean(featuredPost) && otherPosts.length === 0

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="bg-background border-b border-border py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h1 className="font-serif text-4xl font-bold text-foreground mb-2">Career Insights & Tips</h1>
            <p className="text-lg text-muted-foreground">
              Expert advice to help you optimize your CV, pass ATS systems, and land your dream job.
            </p>
          </div>
        </section>

        {!loading && featuredPost && (
          <section className="py-12 border-b border-border">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <Link href={`/blog/${featuredPost.slug}`}>
                <Card className="overflow-hidden hover:shadow-lg transition cursor-pointer">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-8">
                    <div className="flex flex-col justify-center">
                      <Badge className="w-fit mb-4 bg-primary/10 text-primary border-primary/20">
                        {featuredPost.category}
                      </Badge>
                      <h2 className="font-serif text-3xl font-bold text-foreground mb-3">
                        {featuredPost.title}
                      </h2>
                      <p className="text-muted-foreground mb-4">{featuredPost.excerpt}</p>
                      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <User className="w-4 h-4" />
                          {featuredPost.author}
                        </div>
                        <div className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {featuredPost.createdAt?.toDate?.().toLocaleDateString?.()}
                        </div>
                      </div>
                    </div>
                    {featuredPost.featuredImage || featuredPost.image ? (
                      <img
                        src={featuredPost.featuredImage || featuredPost.image}
                        alt={featuredPost.title}
                        className="h-64 w-full rounded-lg object-cover md:h-auto"
                      />
                    ) : (
                      <div className="bg-secondary rounded-lg h-64 md:h-auto flex items-center justify-center text-muted-foreground">
                        Featured Image
                      </div>
                    )}
                  </div>
                </Card>
              </Link>
            </div>
          </section>
        )}

        {!loading && featuredPost && (
          <section className="bg-muted py-4 border-b border-border">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <AdSlot slotName="blog-after-featured" />
            </div>
          </section>
        )}

        {!loading && showInlineSlotAfterFeaturedOnly && (
          <section className="py-6 border-b border-border">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex justify-center">
              <AdSlot slotName="blog-inline" />
            </div>
          </section>
        )}

        <section className="py-8 border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap gap-2">
              {categories.map((category) => (
                <Button
                  key={category}
                  variant={selectedCategory === category ? 'default' : 'outline'}
                  onClick={() => setSelectedCategory(category)}
                  size="sm"
                >
                  {category}
                </Button>
              ))}
            </div>
          </div>
        </section>

        <section className="py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-64 bg-muted rounded-lg animate-pulse" />
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {otherPosts.flatMap((post, index) => {
                    const items = [
                      <Link key={post.id} href={`/blog/${post.slug}`}>
                        <Card className="p-6 hover:shadow-lg transition h-full flex flex-col cursor-pointer">
                          <Badge className="w-fit mb-3 bg-primary/10 text-primary border-primary/20">
                            {post.category}
                          </Badge>
                          <h3 className="font-serif text-lg font-bold text-foreground mb-2">
                            {post.title}
                          </h3>
                          <p className="text-muted-foreground text-sm mb-4 flex-1">
                            {post.excerpt}
                          </p>
                          <div className="flex justify-between items-center pt-4 border-t border-border">
                            <div className="text-xs text-muted-foreground">
                              <p>{post.author}</p>
                              <p>{post.createdAt?.toDate?.().toLocaleDateString?.()}</p>
                            </div>
                            <ArrowRight className="w-4 h-4 text-primary" />
                          </div>
                        </Card>
                      </Link>,
                    ]

                    if (index === inlineInsertIndex) {
                      items.push(
                        <div key="blog-inline-slot" className="md:col-span-2 lg:col-span-3 flex justify-center">
                          <AdSlot slotName="blog-inline" />
                        </div>
                      )
                    }

                    return items
                  })}
                </div>

                {filteredPosts.length === 0 && (
                  <div className="text-center py-12">
                    <p className="text-muted-foreground">No posts found in this category.</p>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <section className="py-16 bg-foreground text-white">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <h2 className="font-serif text-3xl font-bold mb-4">
              Get Career Tips in Your Inbox
            </h2>
            <p className="text-gray-300 mb-6">
              Subscribe to our newsletter for weekly CV tips, job search strategies, and career advice.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                placeholder="Enter your email"
                className="flex-1 px-4 py-3 rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <Button className="bg-primary hover:bg-primary/90">Subscribe</Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}
