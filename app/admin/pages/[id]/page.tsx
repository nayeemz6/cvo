'use client';

import { use, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { PageForm } from '@/components/page-form';
import { getErrorMessage } from '@/lib/api-utils';

interface EditPageProps {
  params: Promise<{ id: string }>;
}

export default function EditPage({ params }: EditPageProps) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;

  const [page, setPage] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchPage = async () => {
      try {
        const snapshot = await getDoc(doc(db, 'pages', id));

        if (snapshot.exists()) {
          setPage(snapshot.data());
        } else {
          setError('Page not found');
        }
      } catch (err) {
        setError(getErrorMessage(err) || 'Failed to fetch page');
      } finally {
        setLoading(false);
      }
    };

    fetchPage();
  }, [id]);

  if (loading) {
    return <div className="text-muted-foreground">Loading page...</div>;
  }

  if (error) {
    return <div className="rounded-lg border border-destructive bg-red-50 p-4 text-destructive dark:bg-red-900/20">{error}</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl font-bold text-foreground">Edit Page</h1>
        <p className="mt-2 text-muted-foreground">Update your saved page content.</p>
      </div>

      {page && <PageForm initialData={page} pageId={id} />}
    </div>
  );
}
