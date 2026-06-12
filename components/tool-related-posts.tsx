'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Calendar, FileText } from 'lucide-react'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'

import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { db } from '@/lib/firebase'
import { DEFAULT_TOOL_RELATED_POSTS_CONFIG, normalizeCvToolConfig, type ToolRelatedPostsConfig } from '@/lib/cv-templates'

type RelatedPostTarget = 'cvOptimizer' | 'atsChecker'

interface ToolRelatedPostsProps {
  target: RelatedPostTarget
}

interface RelatedBlogPost {
  id: string
  title: string
  slug: string
  excerpt: string
  category: string
  createdAt: unknown
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function getTimestamp(value: unknown) {
  if (!value) {
    return 0
  }

  if (value instanceof Date) {
    return value.getTime()
  }

  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof value.toDate === 'function') {
    const date = value.toDate()
    return date instanceof Date ? date.getTime() : 0
  }

  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? 0 : date.getTime()
  }

  return 0
}

function formatDate(value: unknown) {
  const timestamp = getTimestamp(value)

  if (!timestamp) {
    return 'Recently'
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp))
}

function mapBlogPost(id: string, value: Record<string, unknown>, fallbackCategory: string): RelatedBlogPost {
  return {
    id,
    title: readString(value.title) || 'Untitled article',
    slug: readString(value.slug) || id,
    excerpt: readString(value.excerpt) || readString(value.content).slice(0, 150),
    category: readString(value.category) || fallbackCategory,
    createdAt: value.createdAt,
  }
}

function isPublicBlogRecord(value: Record<string, unknown>) {
  return value.status !== 'draft'
}

export function ToolRelatedPosts({ target }: ToolRelatedPostsProps) {
  const [posts, setPosts] = useState<RelatedBlogPost[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [config, setConfig] = useState<ToolRelatedPostsConfig>(DEFAULT_TOOL_RELATED_POSTS_CONFIG)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    const loadRelatedPosts = async () => {
      setLoading(true)

      try {
        const [blogsSnapshot, toolsSnapshot] = await Promise.all([
          getDocs(collection(db, 'blogs')),
          getDoc(doc(db, 'site_config', 'cv_tools')),
        ])

        if (!active) {
          return
        }

        const toolConfig = toolsSnapshot.exists()
          ? normalizeCvToolConfig(toolsSnapshot.data())
          : normalizeCvToolConfig(null)

        const blogPosts = blogsSnapshot.docs
          .filter((blogDoc) => isPublicBlogRecord(blogDoc.data()))
          .map((blogDoc) => mapBlogPost(blogDoc.id, blogDoc.data(), toolConfig.relatedPosts.fallbackCategory))
          .sort((first, second) => getTimestamp(second.createdAt) - getTimestamp(first.createdAt))

        setPosts(blogPosts)
        setConfig(toolConfig.relatedPosts)
        setSelectedIds(
          target === 'cvOptimizer'
            ? toolConfig.relatedPosts.cvOptimizerBlogIds
            : toolConfig.relatedPosts.atsCheckerBlogIds
        )
      } catch (error) {
        console.error('Error loading related posts:', error)

        if (active) {
          setPosts([])
          setSelectedIds([])
          setConfig(DEFAULT_TOOL_RELATED_POSTS_CONFIG)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadRelatedPosts()

    return () => {
      active = false
    }
  }, [target])

  const visiblePosts = useMemo(() => {
    const selectedPosts = selectedIds
      .map((id) => posts.find((post) => post.id === id))
      .filter((post): post is RelatedBlogPost => Boolean(post))

    return (selectedPosts.length > 0 ? selectedPosts : posts).slice(0, 3)
  }, [posts, selectedIds])

  if (loading) {
    return (
      <section className="border-t border-border bg-background py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-56 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        </div>
      </section>
    )
  }

  if (visiblePosts.length === 0) {
    return null
  }

  return (
    <section className="border-t border-border bg-background py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
              <FileText className="h-4 w-4" />
              {config.eyebrow}
            </div>
            <h2 className="font-serif text-3xl font-bold text-foreground">{config.heading}</h2>
          </div>
          <Button asChild variant="outline">
            <Link href="/blog">{config.ctaLabel}</Link>
          </Button>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {visiblePosts.map((post) => (
            <Link key={post.id} href={`/blog/${post.slug}`} className="group">
              <Card className="flex h-full flex-col p-6 transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <Badge variant="secondary">{post.category}</Badge>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="h-3 w-3" />
                    {formatDate(post.createdAt)}
                  </span>
                </div>
                <h3 className="font-serif text-xl font-semibold text-foreground">{post.title}</h3>
                <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">{post.excerpt}</p>
                <div className="mt-6 flex items-center text-sm font-semibold text-primary">
                  Read article
                  <ArrowRight className="ml-2 h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
