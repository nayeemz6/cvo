'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';
import { contactPageSchema, type ContactPageInput } from '@/lib/schemas';
import { Switch } from '@/components/ui/switch';

interface ContactPageFormProps {
  initialData: ContactPageInput;
}

export function ContactPageForm({ initialData }: ContactPageFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ContactPageInput>({
    resolver: zodResolver(contactPageSchema),
    defaultValues: initialData,
  });

  useEffect(() => {
    reset(initialData);
  }, [initialData, reset]);

  const showPhone = watch('showPhone');

  const onSubmit = async (data: ContactPageInput) => {
    setIsSubmitting(true);
    setSubmitMessage('');
    setSubmitError('');

    try {
      await setDoc(
        doc(db, 'site_config', 'contact'),
        {
          ...data,
          updatedAt: new Date(),
        },
        { merge: true }
      );

      setSubmitMessage('Contact page content updated successfully.');
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to update contact page content');
    } finally {
      setIsSubmitting(false);
    }
  };

  const fields: Array<{
    name: keyof ContactPageInput;
    label: string;
    type?: 'text' | 'email';
    rows?: number;
  }> = [
    { name: 'title', label: 'Page Title' },
    { name: 'subtitle', label: 'Page Subtitle', rows: 3 },
    { name: 'formTitle', label: 'Form Title' },
    { name: 'emailLabel', label: 'Email Card Label' },
    { name: 'emailValue', label: 'Email Address', type: 'email' },
    { name: 'emailHelpText', label: 'Email Help Text' },
    { name: 'phoneLabel', label: 'Phone Card Label' },
    { name: 'phoneValue', label: 'Phone Number' },
    { name: 'phoneHelpText', label: 'Phone Help Text' },
    { name: 'locationLabel', label: 'Location Card Label' },
    { name: 'locationValue', label: 'Location' , rows: 3},
  ];

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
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

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4 lg:col-span-2">
          <div>
            <p className="text-sm font-medium text-foreground">Show phone card</p>
            <p className="text-xs text-muted-foreground">Display the public phone number on the Contact page.</p>
          </div>
          <Switch
            checked={showPhone}
            onCheckedChange={(checked) => setValue('showPhone', checked, { shouldDirty: true, shouldValidate: true })}
            aria-label="Show phone card"
          />
        </div>

        {fields.filter((field) => showPhone || !field.name.startsWith('phone')).map((field) => {
          const fieldError = errors[field.name];
          const isTextarea = Boolean(field.rows);

          return (
            <div key={field.name} className={isTextarea ? 'lg:col-span-2 space-y-2' : 'space-y-2'}>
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
                  type={field.type || 'text'}
                  className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              )}
              {fieldError && (
                <p className="text-sm text-destructive">{fieldError.message}</p>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
      >
        {isSubmitting ? 'Saving...' : 'Save Contact Page'}
      </button>
    </form>
  );
}
