'use client';

import { use, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { BlogForm } from '@/components/blog-form';
import { getErrorMessage } from '@/lib/api-utils';

interface EditBlogPageProps {
  params: Promise<{ id: string }>; // params may be a promise in client components
}

export default function EditBlogPage({ params }: EditBlogPageProps) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;

  const [blog, setBlog] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchBlog = async () => {
      try {
        const docRef = doc(db, 'blogs', id);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          setBlog(docSnap.data());
        } else {
          setError('Blog post not found');
        }
      } catch (err) {
        setError(getErrorMessage(err) || 'Failed to fetch blog post');
      } finally {
        setLoading(false);
      }
    };

    fetchBlog();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-muted-foreground">Loading blog...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 dark:bg-red-900/20 border border-destructive rounded-lg p-4">
        <p className="text-destructive">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold font-serif text-foreground">
          Edit Blog Post
        </h1>
        <p className="text-muted-foreground mt-2">
          Update the blog post details
        </p>
      </div>

      {blog && <BlogForm initialData={blog} blogId={id} />}
    </div>
  );
}
