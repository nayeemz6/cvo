'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, query } from 'firebase/firestore';
import Link from 'next/link';

import { db } from '@/lib/firebase';

interface FAQ {
  id: string;
  question: string;
  answer: string;
  createdAt?: any;
}

export default function FAQsManagementPage() {
  const [faqs, setFaqs] = useState<FAQ[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);

  useEffect(() => {
    const fetchFAQs = async () => {
      try {
        const querySnapshot = await getDocs(query(collection(db, 'faqs')));
        const faqData: FAQ[] = [];
        querySnapshot.forEach((faqDoc) => {
          faqData.push({ id: faqDoc.id, ...faqDoc.data() } as FAQ);
        });
        setFaqs(faqData.sort((a, b) => b.createdAt?.toDate?.() - a.createdAt?.toDate?.()));
      } catch (error) {
        console.error('Error fetching FAQs:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchFAQs();
  }, []);

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this FAQ?')) {
      setDeleteLoading(id);
      try {
        await deleteDoc(doc(db, 'faqs', id));
        setFaqs(faqs.filter((faq) => faq.id !== id));
      } catch (error) {
        console.error('Error deleting FAQ:', error);
      } finally {
        setDeleteLoading(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-serif text-4xl font-bold text-foreground">Manage FAQs</h1>
          <p className="mt-2 text-muted-foreground">
            Create, edit, and delete frequently asked questions
          </p>
        </div>
        <Link
          href="/admin/faqs/new"
          className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90"
        >
          + New FAQ
        </Link>
      </div>

      {loading ? (
        <div className="py-12 text-center">
          <p className="text-muted-foreground">Loading FAQs...</p>
        </div>
      ) : faqs.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center">
          <p className="mb-4 text-muted-foreground">No FAQs yet</p>
          <Link href="/admin/faqs/new" className="font-medium text-primary hover:underline">
            Create your first FAQ
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {faqs.map((faq) => (
            <div
              key={faq.id}
              className="rounded-lg border border-border bg-card p-6 transition-all hover:border-primary"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-foreground">{faq.question}</h3>
                  <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{faq.answer}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admin/faqs/${faq.id}`}
                    className="rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-foreground transition-all hover:bg-opacity-80"
                  >
                    Edit
                  </Link>
                  <button
                    onClick={() => handleDelete(faq.id)}
                    disabled={deleteLoading === faq.id}
                    className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
                  >
                    {deleteLoading === faq.id ? 'Deleting...' : 'Delete'}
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
