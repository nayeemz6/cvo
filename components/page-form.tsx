'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { addDoc, collection, doc, query, serverTimestamp, updateDoc, where, getDocs, type FieldValue } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { pageSchema, type PageInput } from '@/lib/schemas';
import { ImagePlus, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarkdownInsertDialog } from '@/components/markdown-insert-dialog';
import { getErrorMessage } from '@/lib/api-utils';

const MDEditor = dynamic(() => import('@uiw/react-md-editor'), { ssr: false });

interface PageFormProps {
  initialData?: Partial<PageInput>;
  pageId?: string;
}

function buildLinkMarkup(text: string, url: string, openInNewTab: boolean) {
  if (openInNewTab) {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  }

  return `[${text}](${url})`;
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

export function PageForm({ initialData, pageId }: PageFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isSlugEdited, setIsSlugEdited] = useState(Boolean(initialData?.slug));
  const contentEditorWrapperRef = useRef<HTMLDivElement | null>(null);
  const [markdownDialogMode, setMarkdownDialogMode] = useState<'link' | 'image' | null>(null);
  const [markdownDialogDefaultText, setMarkdownDialogDefaultText] = useState('');

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    getValues,
    reset,
    formState: { errors },
  } = useForm<PageInput>({
    resolver: zodResolver(pageSchema),
    defaultValues: {
      title: initialData?.title || '',
      slug: initialData?.slug || '',
      content: initialData?.content || '',
      metaTitle: initialData?.metaTitle || '',
      metaDescription: initialData?.metaDescription || '',
      enabled: initialData?.enabled ?? true,
    },
  });

  const title = watch('title');

  useEffect(() => {
    reset({
      title: initialData?.title || '',
      slug: initialData?.slug || '',
      content: initialData?.content || '',
      metaTitle: initialData?.metaTitle || '',
      metaDescription: initialData?.metaDescription || '',
      enabled: initialData?.enabled ?? true,
    });
    setIsSlugEdited(Boolean(initialData?.slug));
  }, [initialData, reset]);

  useEffect(() => {
    if (!isSlugEdited && title) {
      setValue('slug', slugify(title), { shouldValidate: true, shouldDirty: true });
    }
  }, [isSlugEdited, setValue, title]);

  const insertIntoContent = (snippet: string) => {
    const currentValue = getValues('content') || '';
    const textarea = contentEditorWrapperRef.current?.querySelector('textarea');

    if (!textarea) {
      const separator = currentValue.trim().length > 0 ? '\n\n' : '';
      setValue('content', `${currentValue}${separator}${snippet}`, {
        shouldValidate: true,
        shouldDirty: true,
      });
      return;
    }

    const start = textarea.selectionStart ?? currentValue.length;
    const end = textarea.selectionEnd ?? currentValue.length;
    const nextValue = `${currentValue.slice(0, start)}${snippet}${currentValue.slice(end)}`;
    const nextCursor = start + snippet.length;

    setValue('content', nextValue, {
      shouldValidate: true,
      shouldDirty: true,
    });

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleInsertContentLink = () => {
    const textarea = contentEditorWrapperRef.current?.querySelector('textarea');
    const currentValue = getValues('content') || '';
    const selectedText =
      textarea && textarea.selectionStart !== textarea.selectionEnd
        ? currentValue.slice(textarea.selectionStart, textarea.selectionEnd)
        : '';
    setMarkdownDialogDefaultText(selectedText || 'Read more');
    setMarkdownDialogMode('link');
  };

  const handleInsertContentImage = () => {
    setMarkdownDialogDefaultText('Page image');
    setMarkdownDialogMode('image');
  };

  const onSubmit = async (data: PageInput) => {
    setIsSubmitting(true);
    setSubmitError('');

    try {
      const existingPages = await getDocs(query(collection(db, 'pages'), where('slug', '==', data.slug)));
      const duplicate = existingPages.docs.find((snapshot) => snapshot.id !== pageId);

      if (duplicate) {
        throw new Error('Another page already uses this slug');
      }

      const payload = Object.fromEntries(
        Object.entries({
          ...data,
          metaTitle: data.metaTitle || null,
          metaDescription: data.metaDescription || null,
          updatedAt: serverTimestamp(),
        }).filter(([, value]) => value !== undefined)
      ) as Record<string, string | boolean | null | FieldValue>

      if (pageId) {
        await updateDoc(doc(db, 'pages', pageId), payload);
      } else {
        await addDoc(collection(db, 'pages'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      router.push('/admin/pages');
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to save page');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-4xl space-y-6">
      {markdownDialogMode ? (
        <MarkdownInsertDialog
          open
          mode={markdownDialogMode}
          defaultText={markdownDialogDefaultText}
          onOpenChange={(open) => {
            if (!open) {
              setMarkdownDialogMode(null);
            }
          }}
          onConfirm={({ url, text, openInNewTab }) => {
            insertIntoContent(
              markdownDialogMode === 'link'
                ? buildLinkMarkup(text, url, openInNewTab)
                : `![${text}](${url})`
            );
          }}
        />
      ) : null}

      {submitError && (
        <div className="rounded-lg border border-destructive bg-red-50 p-4 text-sm text-destructive dark:bg-red-900/20">
          {submitError}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-sm font-medium">Title *</label>
          <input
            {...register('title')}
            type="text"
            placeholder="Privacy Policy"
            className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.title && <p className="text-sm text-destructive">{errors.title.message}</p>}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Slug *</label>
          <input
            {...register('slug')}
            type="text"
            placeholder="privacy"
            onChange={(event) => {
              setIsSlugEdited(true);
              setValue('slug', slugify(event.target.value), { shouldValidate: true, shouldDirty: true });
            }}
            className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="text-xs text-muted-foreground">This controls the URL. Example: `privacy` or `cookie-policy`.</p>
          {errors.slug && <p className="text-sm text-destructive">{errors.slug.message}</p>}
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Content *</label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleInsertContentLink}>
            <Link2 className="h-4 w-4" />
            Insert Link
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleInsertContentImage}>
            <ImagePlus className="h-4 w-4" />
            Insert Image
          </Button>
        </div>
        <div data-color-mode="light" ref={contentEditorWrapperRef}>
          <Controller
            control={control}
            name="content"
            render={({ field }) => (
              <MDEditor
                value={field.value}
                onChange={(value) => field.onChange(value || '')}
                preview="edit"
                height={420}
                textareaProps={{ placeholder: 'Write the page content here...' }}
              />
            )}
          />
        </div>
        {errors.content && <p className="text-sm text-destructive">{errors.content.message}</p>}
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-5">
        <div>
          <h3 className="text-lg font-semibold">SEO Settings</h3>
          <p className="mt-1 text-sm text-muted-foreground">Optional metadata for search and sharing cards.</p>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Meta Title</label>
          <input
            {...register('metaTitle')}
            type="text"
            placeholder="Custom page title for search"
            className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.metaTitle && <p className="text-sm text-destructive">{errors.metaTitle.message}</p>}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Meta Description</label>
          <textarea
            {...register('metaDescription')}
            rows={3}
            placeholder="Short summary for search engines"
            className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.metaDescription && <p className="text-sm text-destructive">{errors.metaDescription.message}</p>}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div>
          <h3 className="text-lg font-semibold">Visibility</h3>
          <p className="mt-1 text-sm text-muted-foreground">Turn this page off to hide it from the frontend and block direct access.</p>
        </div>

        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            {...register('enabled')}
            className="h-4 w-4 rounded border-border"
          />
          <span className="text-sm font-medium text-foreground">Page is enabled</span>
        </label>
      </div>

      <div className="flex gap-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
        >
          {isSubmitting ? 'Saving...' : pageId ? 'Update Page' : 'Create Page'}
        </button>
        <button
          type="button"
          onClick={() => router.push('/admin/pages')}
          className="rounded-lg bg-secondary px-6 py-2 font-medium text-foreground transition-all hover:bg-opacity-80"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
