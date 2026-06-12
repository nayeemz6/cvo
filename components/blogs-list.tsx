'use client'

import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { collection, query, getDocs } from 'firebase/firestore'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { Calendar, User, ArrowRight } from 'lucide-react'

export interface BlogPost {
  id: string
  title: string
  slug: string
  excerpt: string
  author: string
  category: string
  createdAt: any
  featured: boolean
  content: string
  status?: 'draft' | 'published'
}

interface BlogsListProps {
  selectedCategory?: string
  featuredOnly?: boolean
}

export function BlogsList({ selectedCategory = 'All', featuredOnly = false }: BlogsListProps) {
  const [blogs, setBlogs] = useState<BlogPost[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchBlogs = async () => {
      try {
        const q = query(collection(db, 'blogs'))
        const querySnapshot = await getDocs(q)
        const blogsData: BlogPost[] = []
        const categorySet = new Set<string>()

        querySnapshot.forEach((doc) => {
          const blog = {
            id: doc.id,
            ...doc.data(),
          } as BlogPost

          if (blog.status !== 'draft') {
            blogsData.push(blog)
            if (blog.category) categorySet.add(blog.category)
          }
        })

        // Sort by creation date, newest first, while tolerating older records without timestamps.
        blogsData.sort((a, b) => {
          const aTime = a.createdAt?.toDate?.()?.getTime?.() ?? 0
          const bTime = b.createdAt?.toDate?.()?.getTime?.() ?? 0
          return bTime - aTime
        })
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

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-64 bg-muted rounded-lg animate-pulse" />
        ))}
      </div>
    )
  }

  let filteredBlogs = blogs
  if (selectedCategory !== 'All') {
    filteredBlogs = blogs.filter((blog) => blog.category === selectedCategory)
  }
  if (featuredOnly) {
    filteredBlogs = filteredBlogs.filter((blog) => blog.featured)
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp) return 'Recently'
    const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp)
    return Number.isNaN(date.getTime()) ? 'Recently' : date.toLocaleDateString()
  }

  if (filteredBlogs.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground text-lg">No blog posts found.</p>
      </div>
    )
  }

  return {
    blogs: filteredBlogs,
    categories,
    postsBlock: (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {filteredBlogs.map((blog) => (
          <Link key={blog.id} href={`/blog/${blog.slug}`}>
            <Card className="p-6 hover:shadow-lg transition h-full cursor-pointer flex flex-col">
              <div className="flex gap-2 mb-3">
                <Badge>{blog.category}</Badge>
                {blog.featured && <Badge variant="secondary">Featured</Badge>}
              </div>

              <h3 className="font-semibold text-lg text-foreground mb-2">{blog.title}</h3>

              <p className="text-sm text-muted-foreground mb-4 flex-1">{blog.excerpt}</p>

              <div className="space-y-2 text-xs text-muted-foreground mb-4">
                <div className="flex items-center gap-2">
                  <User className="w-3 h-3" />
                  <span>{blog.author}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-3 h-3" />
                  <span>{formatDate(blog.createdAt)}</span>
                </div>
              </div>

              <Button size="sm" className="w-full" variant="outline">
                Read Article
                <ArrowRight className="w-3 h-3 ml-2" />
              </Button>
            </Card>
          </Link>
        ))}
      </div>
    ),
  }
}
