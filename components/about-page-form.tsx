'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';
import { aboutPageSchema, type AboutPageInput } from '@/lib/schemas';

interface AboutPageFormProps {
  initialData: AboutPageInput;
}

export function AboutPageForm({ initialData }: AboutPageFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AboutPageInput>({
    resolver: zodResolver(aboutPageSchema),
    defaultValues: initialData,
  });

  useEffect(() => {
    reset(initialData);
  }, [initialData, reset]);

  const onSubmit = async (data: AboutPageInput) => {
    setIsSubmitting(true);
    setSubmitMessage('');
    setSubmitError('');

    try {
      await setDoc(
        doc(db, 'site_config', 'about'),
        {
          ...data,
          updatedAt: new Date(),
        },
        { merge: true }
      );

      setSubmitMessage('About page content updated successfully.');
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to update About page content');
    } finally {
      setIsSubmitting(false);
    }
  };

  const fields: Array<{
    name: keyof AboutPageInput;
    label: string;
    rows?: number;
    group: string;
  }> = [
    { name: 'title', label: 'Page Title', group: 'Hero' },
    { name: 'subtitle', label: 'Page Subtitle', rows: 3, group: 'Hero' },
    { name: 'missionTitle', label: 'Mission Card Title', group: 'Highlights' },
    { name: 'missionText', label: 'Mission Card Text', rows: 3, group: 'Highlights' },
    { name: 'visionTitle', label: 'Vision Card Title', group: 'Highlights' },
    { name: 'visionText', label: 'Vision Card Text', rows: 3, group: 'Highlights' },
    { name: 'valuesTitle', label: 'Values Card Title', group: 'Highlights' },
    { name: 'valuesText', label: 'Values Card Text', rows: 3, group: 'Highlights' },
    { name: 'storyTitle', label: 'Story Section Title', group: 'Story' },
    { name: 'storyParagraphOne', label: 'Story Paragraph One', rows: 4, group: 'Story' },
    { name: 'storyParagraphTwo', label: 'Story Paragraph Two', rows: 4, group: 'Story' },
    { name: 'storyParagraphThree', label: 'Story Paragraph Three', rows: 4, group: 'Story' },
    { name: 'ctaTitle', label: 'CTA Title', group: 'CTA' },
    { name: 'ctaText', label: 'CTA Text', rows: 3, group: 'CTA' },
    { name: 'ctaButtonText', label: 'CTA Button Text', group: 'CTA' },
    { name: 'ctaButtonLink', label: 'CTA Button Link', group: 'CTA' },
  ];

  const groupedFields = ['Hero', 'Highlights', 'Story', 'CTA'].map((group) => ({
    group,
    fields: fields.filter((field) => field.group === group),
  }));

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
      {submitMessage && (
        <div className="rounded-lg border border-primary/30 bg-primary/10 p-4 text-sm text-foreground">
          {submitMessage}
        </div>
      )}
      {submitError && (
        <div className="rounded-lg border border-destructive bg-red-50 p-4 text-sm text-destructive dark:bg-red-900/20">
          {submitError}
        </div>
      )}

      {groupedFields.map(({ group, fields }) => (
        <div key={group} className="space-y-6 rounded-xl border border-border bg-card p-6">
          <div>
            <h3 className="text-xl font-semibold text-foreground">{group}</h3>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {fields.map((field) => {
              const fieldError = errors[field.name];
              const isTextarea = Boolean(field.rows);

              return (
                <div key={field.name} className={isTextarea ? 'space-y-2 lg:col-span-2' : 'space-y-2'}>
                  <label className="block text-sm font-medium text-foreground">{field.label}</label>
                  {isTextarea ? (
                    <textarea
                      {...register(field.name)}
                      rows={field.rows}
                      className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  ) : (
                    <input
                      {...register(field.name)}
                      type="text"
                      className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  )}
                  {fieldError && <p className="text-sm text-destructive">{fieldError.message}</p>}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <button
        type="submit"
        disabled={isSubmitting}
        className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
      >
        {isSubmitting ? 'Saving...' : 'Save About Page'}
      </button>
    </form>
  );
}
