'use client';

import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import { useState } from 'react';

import { db } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';
import { faqSchema, type FAQInput } from '@/lib/schemas';

interface FAQFormProps {
  initialData?: Partial<FAQInput> & { order?: number; createdAt?: unknown };
  faqId?: string;
}

export function FAQForm({ initialData, faqId }: FAQFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FAQInput>({
    resolver: zodResolver(faqSchema),
    defaultValues: {
      question: initialData?.question || '',
      answer: initialData?.answer || '',
    },
  });

  const onSubmit = async (data: FAQInput) => {
    setIsSubmitting(true);
    setSubmitError('');

    try {
      const faqData = {
        ...data,
        order: initialData?.order ?? 0,
        createdAt: faqId ? initialData?.createdAt : new Date(),
        updatedAt: new Date(),
      };

      if (faqId) {
        await updateDoc(doc(db, 'faqs', faqId), faqData);
      } else {
        await addDoc(collection(db, 'faqs'), faqData);
      }

      router.push('/admin/faqs');
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to save FAQ');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-2xl space-y-6">
      {submitError && (
        <div className="rounded-lg border border-destructive bg-red-50 p-4 dark:bg-red-900/20">
          <p className="text-sm text-destructive">{submitError}</p>
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-sm font-medium">Question *</label>
        <input
          {...register('question')}
          type="text"
          placeholder="How does CVOPTIMIZER help improve my CV?"
          className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.question && <p className="text-sm text-destructive">{errors.question.message}</p>}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Answer *</label>
        <textarea
          {...register('answer')}
          rows={6}
          placeholder="Write the answer visitors will see on the site."
          className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.answer && <p className="text-sm text-destructive">{errors.answer.message}</p>}
      </div>

      <div className="flex gap-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
        >
          {isSubmitting ? 'Saving...' : faqId ? 'Update FAQ' : 'Create FAQ'}
        </button>
        <button
          type="button"
          onClick={() => router.push('/admin/faqs')}
          className="rounded-lg bg-secondary px-6 py-2 font-medium text-foreground transition-all hover:bg-opacity-80"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
