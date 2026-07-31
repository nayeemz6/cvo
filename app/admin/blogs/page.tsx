'use client';

import { useCallback, useEffect, useState } from 'react';
import { collection, query, getDocsFromServer, deleteDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Link from 'next/link';
import { Eye, RefreshCw } from 'lucide-react';

interface Blog {
  id: string;
  title: string;
  category: string;
  author: string;
  createdAt: any;
  status?: 'draft' | 'published';
  views?: number;
}

export default function BlogsManagementPage() {
  const [blogs, setBlogs] = useState<Blog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);

  const fetchBlogs = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    }

    try {
      const q = query(collection(db, 'blogs'));
      const querySnapshot = await getDocsFromServer(q);
      const blogsData: Blog[] = [];
      querySnapshot.forEach((doc) => {
        blogsData.push({ id: doc.id, ...doc.data() } as Blog);
      });
      setBlogs(
        blogsData.sort((a, b) => {
          const aTime = a.createdAt?.toDate?.()?.getTime?.() ?? 0;
          const bTime = b.createdAt?.toDate?.()?.getTime?.() ?? 0;
          return bTime - aTime;
        })
      );
    } catch (error) {
      console.error('Error fetching blogs:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchBlogs();
  }, [fetchBlogs]);

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this blog post?')) {
      setDeleteLoading(id);
      try {
        await deleteDoc(doc(db, 'blogs', id));
        setBlogs(blogs.filter((blog) => blog.id !== id));
      } catch (error) {
        console.error('Error deleting blog:', error);
      } finally {
        setDeleteLoading(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-3xl font-bold font-serif text-foreground sm:text-4xl">
            Manage Blogs
          </h1>
          <p className="text-muted-foreground mt-2">
            Create, edit, and delete blog posts
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <button
            type="button"
            onClick={() => void fetchBlogs(true)}
            disabled={refreshing}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {refreshing ? 'Refreshing...' : 'Refresh views'}
          </button>
          <Link
            href="/admin/blogs/new"
            className="inline-flex w-full items-center justify-center rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90 sm:w-auto"
          >
            + New Post
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12">
          <p className="text-muted-foreground">Loading blogs...</p>
        </div>
      ) : blogs.length === 0 ? (
        <div className="text-center py-12 bg-card border border-border rounded-lg">
          <p className="text-muted-foreground mb-4">No blog posts yet</p>
          <Link
            href="/admin/blogs/new"
            className="text-primary hover:underline font-medium"
          >
            Create your first blog post
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {blogs.map((blog) => (
            <div
              key={blog.id}
              className="bg-card border border-border rounded-lg p-4 hover:border-primary transition-all sm:p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <h3 className="break-words text-xl font-bold text-foreground">
                    {blog.title}
                  </h3>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                    <span>📁 {blog.category}</span>
                    <span>✍️ {blog.author}</span>
                    <span className="inline-flex items-center gap-1.5" title="Recorded article views">
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      {Math.max(0, Number(blog.views) || 0).toLocaleString()} views
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        blog.status === 'draft'
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                          : 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-200'
                      }`}
                    >
                      {blog.status === 'draft' ? 'Draft' : 'Published'}
                    </span>
                  </div>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                  <Link
                    href={`/admin/blogs/${blog.id}`}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-foreground transition-all hover:bg-opacity-80 sm:w-auto"
                  >
                    Edit
                  </Link>
                  <button
                    onClick={() => handleDelete(blog.id)}
                    disabled={deleteLoading === blog.id}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-all hover:bg-opacity-90 disabled:opacity-50 sm:w-auto"
                  >
                    {deleteLoading === blog.id ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
