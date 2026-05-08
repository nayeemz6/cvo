'use client';

import { use, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';

import { FAQForm } from '@/components/faq-form';
import { db } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';
import type { FAQInput } from '@/lib/schemas';

interface EditFAQPageProps {
  params: Promise<{ id: string }>;
}

export default function EditFAQPage({ params }: EditFAQPageProps) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;

  const [faq, setFaq] = useState<(Partial<FAQInput> & { order?: number; createdAt?: unknown }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchFAQ = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'faqs', id));

        if (docSnap.exists()) {
          setFaq(docSnap.data() as Partial<FAQInput> & { order?: number; createdAt?: unknown });
        } else {
          setError('FAQ not found');
        }
      } catch (err) {
        setError(getErrorMessage(err) || 'Failed to fetch FAQ');
      } finally {
        setLoading(false);
      }
    };

    fetchFAQ();
  }, [id]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">Loading FAQ...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive bg-red-50 p-4 dark:bg-red-900/20">
        <p className="text-destructive">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl font-bold text-foreground">Edit FAQ</h1>
        <p className="mt-2 text-muted-foreground">Update the FAQ content shown on your site</p>
      </div>

      {faq && <FAQForm initialData={faq} faqId={id} />}
    </div>
  );
}
