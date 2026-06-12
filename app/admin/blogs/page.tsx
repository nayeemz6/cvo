'use client';

import { useEffect, useState } from 'react';
import { collection, query, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Link from 'next/link';

interface Blog {
  id: string;
  title: string;
  category: string;
  author: string;
  createdAt: any;
  status?: 'draft' | 'published';
}

export default function BlogsManagementPage() {
  const [blogs, setBlogs] = useState<Blog[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);

  const fetchBlogs = async () => {
    try {
      const q = query(collection(db, 'blogs'));
      const querySnapshot = await getDocs(q);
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
    }
  };

  useEffect(() => {
    fetchBlogs();
  }, []);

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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold font-serif text-foreground">
            Manage Blogs
          </h1>
          <p className="text-muted-foreground mt-2">
            Create, edit, and delete blog posts
          </p>
        </div>
        <Link
          href="/admin/blogs/new"
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-opacity-90 font-medium transition-all"
        >
          + New Post
        </Link>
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
              className="bg-card border border-border rounded-lg p-6 hover:border-primary transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-foreground">
                    {blog.title}
                  </h3>
                  <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground">
                    <span>📁 {blog.category}</span>
                    <span>✍️ {blog.author}</span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        blog.status === 'draft'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-green-100 text-green-800'
                      }`}
                    >
                      {blog.status === 'draft' ? 'Draft' : 'Published'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admin/blogs/${blog.id}`}
                    className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium transition-all"
                  >
                    Edit
                  </Link>
                  <button
                    onClick={() => handleDelete(blog.id)}
                    disabled={deleteLoading === blog.id}
                    className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-opacity-90 disabled:opacity-50 text-sm font-medium transition-all"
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
