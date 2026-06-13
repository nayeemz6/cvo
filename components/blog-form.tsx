'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { blogSchema, type BlogInput } from '@/lib/schemas';
import { addDoc, collection, updateDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Link2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarkdownInsertDialog } from '@/components/markdown-insert-dialog';
import { getUnsupportedImageUrlMessage, isUnsupportedSharedImageUrl } from '@/lib/image-url';
import { uploadImageToFirebaseStorage } from '@/lib/firebase-storage-upload';
import { getErrorMessage } from '@/lib/api-utils';

const MDEditor = dynamic(() => import('@uiw/react-md-editor'), { ssr: false });

interface BlogFormProps {
  initialData?: Partial<BlogInput> & { createdAt?: unknown; updatedAt?: unknown };
  blogId?: string;
}

const FEATURED_IMAGE_RECOMMENDED_WIDTH = 1200;
const FEATURED_IMAGE_RECOMMENDED_HEIGHT = 630;
const DEFAULT_EXCERPT_LABEL = "What you'll learn";

function buildLinkMarkup(text: string, url: string, openInNewTab: boolean) {
  if (openInNewTab) {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  }

  return `[${text}](${url})`;
}

function buildImageMarkup(altText: string, url: string) {
  return `![${altText}](${url})\n*Caption: Add a short image caption here.*`;
}

function removeUndefinedValues<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, entryValue]) => entryValue !== undefined)) as T;
}

export function BlogForm({ initialData, blogId }: BlogFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [imagePreviewFailed, setImagePreviewFailed] = useState(false);
  const [featuredImageWarning, setFeaturedImageWarning] = useState('');
  const [imageUploadError, setImageUploadError] = useState('');
  const [isUploadingFeaturedImage, setIsUploadingFeaturedImage] = useState(false);
  const [isUploadingInlineImage, setIsUploadingInlineImage] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const editorWrapperRef = useRef<HTMLDivElement | null>(null);
  const featuredImageUploadRef = useRef<HTMLInputElement | null>(null);
  const inlineImageUploadRef = useRef<HTMLInputElement | null>(null);
  const [markdownDialogMode, setMarkdownDialogMode] = useState<'link' | 'image' | null>(null);
  const [markdownDialogDefaultText, setMarkdownDialogDefaultText] = useState('');

  const categorySuggestions = ['Career Tips', 'Job Search', 'Resume', 'Interview', 'Other'];

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    getValues,
    watch,
    formState: { errors },
  } = useForm<BlogInput>({
    resolver: zodResolver(blogSchema),
    defaultValues: {
      ...initialData,
      tags: initialData?.tags || [],
      excerptLabel: initialData?.excerptLabel || DEFAULT_EXCERPT_LABEL,
      featuredImage: initialData?.featuredImage || initialData?.image || '',
      featuredImageAlt: initialData?.featuredImageAlt || '',
      featuredImageCaption: initialData?.featuredImageCaption || '',
      metaTitle: initialData?.metaTitle || '',
      metaDescription: initialData?.metaDescription || '',
      image: initialData?.image || '',
      status: initialData?.status || 'published',
    },
  });

  const featuredImage = watch('featuredImage');
  const tags = watch('tags') || [];
  const featuredImageField = register('featuredImage');

  useEffect(() => {
    setImagePreviewFailed(false);
    setFeaturedImageWarning('');
    setImageUploadError('');
    reset({
      ...initialData,
      tags: initialData?.tags || [],
      excerptLabel: initialData?.excerptLabel || DEFAULT_EXCERPT_LABEL,
      featuredImage: initialData?.featuredImage || initialData?.image || '',
      featuredImageAlt: initialData?.featuredImageAlt || '',
      featuredImageCaption: initialData?.featuredImageCaption || '',
      metaTitle: initialData?.metaTitle || '',
      metaDescription: initialData?.metaDescription || '',
      image: initialData?.image || '',
      status: initialData?.status || 'published',
    });
  }, [initialData, reset]);

  const addTag = () => {
    const nextTag = tagInput.trim();

    if (!nextTag) return;

    if (!tags.includes(nextTag)) {
      setValue('tags', [...tags, nextTag], { shouldValidate: true, shouldDirty: true });
    }

    setTagInput('');
  };

  const removeTag = (tagToRemove: string) => {
    setValue(
      'tags',
      tags.filter((tag) => tag !== tagToRemove),
      { shouldValidate: true, shouldDirty: true }
    );
  };

  const insertIntoContent = (snippet: string) => {
    const currentValue = getValues('content') || '';
    const textarea = editorWrapperRef.current?.querySelector('textarea');

    if (!textarea) {
      const separator = currentValue.trim().length > 0 ? '\n\n' : '';
      setValue('content', `${currentValue}${separator}${snippet}`, {
        shouldDirty: true,
        shouldValidate: true,
      });
      return;
    }

    const start = textarea.selectionStart ?? currentValue.length;
    const end = textarea.selectionEnd ?? currentValue.length;
    const nextValue = `${currentValue.slice(0, start)}${snippet}${currentValue.slice(end)}`;
    const nextCursor = start + snippet.length;

    setValue('content', nextValue, {
      shouldDirty: true,
      shouldValidate: true,
    });

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleInsertLink = () => {
    const textarea = editorWrapperRef.current?.querySelector('textarea');
    const currentValue = getValues('content') || '';
    const selectedText =
      textarea && textarea.selectionStart !== textarea.selectionEnd
        ? currentValue.slice(textarea.selectionStart, textarea.selectionEnd)
        : '';
    setMarkdownDialogDefaultText(selectedText || 'Read more');
    setMarkdownDialogMode('link');
  };

  const handleInsertImage = () => {
    setMarkdownDialogDefaultText('Article image');
    setMarkdownDialogMode('image');
  };

  const handleFeaturedImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    setImageUploadError('');
    setFeaturedImageWarning('');
    setImagePreviewFailed(false);
    setIsUploadingFeaturedImage(true);

    try {
      const { downloadUrl } = await uploadImageToFirebaseStorage(file, 'blog-images/featured');
      setValue('featuredImage', downloadUrl, {
        shouldDirty: true,
        shouldValidate: true,
      });
    } catch (error) {
      setImageUploadError(getErrorMessage(error) || 'Failed to upload the image to Firebase Storage.');
    } finally {
      setIsUploadingFeaturedImage(false);
      event.target.value = '';
    }
  };

  const handleInlineImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    setImageUploadError('');
    setIsUploadingInlineImage(true);

    try {
      const { downloadUrl } = await uploadImageToFirebaseStorage(file, 'blog-images/content');
      const altText = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Article image';
      insertIntoContent(buildImageMarkup(altText, downloadUrl));
    } catch (error) {
      setImageUploadError(getErrorMessage(error) || 'Failed to upload the image to Firebase Storage.');
    } finally {
      setIsUploadingInlineImage(false);
      event.target.value = '';
    }
  };

  const clearFeaturedImage = () => {
    setValue('featuredImage', '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    setFeaturedImageWarning('');
    setImagePreviewFailed(false);
    setImageUploadError('');

    if (featuredImageUploadRef.current) {
      featuredImageUploadRef.current.value = '';
    }
  };

  const buildSlug = (title: string) =>
    title
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-') || `draft-${Date.now()}`;

  const saveBlog = async (data: Partial<BlogInput>, status: 'draft' | 'published') => {
    setSubmitError('');

    try {
      const title = data.title?.trim();

      if (!title) {
        setSubmitError('Add a title before saving this blog post.');
        return;
      }

      const blogData = removeUndefinedValues({
        ...data,
        title,
        excerptLabel: data.excerptLabel || DEFAULT_EXCERPT_LABEL,
        excerpt: data.excerpt || '',
        content: data.content || '',
        category: data.category || 'Uncategorized',
        author: data.author || 'CVOPTIMIZER',
        image: data.featuredImage || undefined,
        featuredImage: data.featuredImage || undefined,
        featuredImageAlt: data.featuredImageAlt || undefined,
        featuredImageCaption: data.featuredImageCaption || undefined,
        metaTitle: data.metaTitle || title,
        metaDescription: data.metaDescription || data.excerpt,
        status,
        slug: buildSlug(title),
        createdAt: blogId ? initialData?.createdAt : new Date(),
        updatedAt: new Date(),
      });

      if (blogId) {
        await updateDoc(doc(db, 'blogs', blogId), blogData);
      } else {
        await addDoc(collection(db, 'blogs'), blogData);
      }

      router.push('/admin/blogs');
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to save blog');
      throw error;
    }
  };

  const onSubmit = async (data: BlogInput) => {
    setIsSubmitting(true);

    try {
      await saveBlog(data, 'published');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    setIsSavingDraft(true);

    try {
      await saveBlog(getValues(), 'draft');
    } catch {
      // saveBlog already surfaces the user-facing error.
    } finally {
      setIsSavingDraft(false);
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
                : buildImageMarkup(text, url)
            );
          }}
        />
      ) : null}

      {submitError && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-destructive rounded-lg p-4">
          <p className="text-destructive text-sm">{submitError}</p>
        </div>
      )}

      {imageUploadError && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {imageUploadError}
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-sm font-medium">Title *</label>
        <input
          {...register('title')}
          type="text"
          placeholder="Blog post title"
          className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.title && (
          <p className="text-destructive text-sm">{errors.title.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Excerpt Label</label>
        <input
          {...register('excerptLabel')}
          type="text"
          placeholder={DEFAULT_EXCERPT_LABEL}
          className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.excerptLabel && (
          <p className="text-destructive text-sm">{errors.excerptLabel.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Excerpt *</label>
        <textarea
          {...register('excerpt')}
          placeholder="Explain the practical outcome readers will get from this article."
          rows={3}
          className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="rounded-lg border-l-4 border-primary bg-primary/10 px-4 py-3 text-sm leading-7 text-foreground">
          <span className="font-semibold text-primary">
            {watch('excerptLabel') || DEFAULT_EXCERPT_LABEL}:
          </span>{' '}
          {watch('excerpt') || 'Your excerpt will appear in this highlighted intro style on the article page.'}
        </div>
        {errors.excerpt && (
          <p className="text-destructive text-sm">{errors.excerpt.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Content *</label>
        <div className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
          Use markdown headings like <code>## Section title</code> and <code>### Subsection</code> for a cleaner article and automatic table of contents.
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleInsertLink}>
            <Link2 className="h-4 w-4" />
            Insert Link
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleInsertImage}>
            <ImagePlus className="h-4 w-4" />
            Insert Image
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isUploadingInlineImage}
            onClick={() => inlineImageUploadRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            {isUploadingInlineImage ? 'Uploading...' : 'Upload Image'}
          </Button>
          <input
            ref={inlineImageUploadRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleInlineImageUpload}
          />
        </div>
        <div data-color-mode="light" ref={editorWrapperRef}>
          <Controller
            control={control}
            name="content"
            render={({ field }) => (
              <MDEditor
                value={field.value}
                onChange={(value) => field.onChange(value || '')}
                preview="edit"
                height={420}
                textareaProps={{
                  placeholder:
                    '# Strong opening headline\n\nWrite a compelling introduction here...\n\n## Key takeaway\n\nExplain the point clearly.\n\n### Practical tip\n\nAdd depth, examples, or steps.',
                }}
              />
            )}
          />
        </div>
        {errors.content && (
          <p className="text-destructive text-sm">{errors.content.message}</p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="block text-sm font-medium">Category *</label>
          <input
            {...register('category')}
            list="blog-category-suggestions"
            type="text"
            placeholder="Add or choose a category"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <datalist id="blog-category-suggestions">
            {categorySuggestions.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <p className="text-xs text-muted-foreground">
            You can pick one of the suggested categories or type your own.
          </p>
          {errors.category && (
            <p className="text-destructive text-sm">{errors.category.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Author *</label>
          <input
            {...register('author')}
            type="text"
            placeholder="Author name"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.author && (
            <p className="text-destructive text-sm">{errors.author.message}</p>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <label className="block text-sm font-medium">Tags</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={tagInput}
            onChange={(event) => setTagInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addTag();
              }
            }}
            type="text"
            placeholder="Add a tag and press Enter"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="button"
            onClick={addTag}
            className="px-4 py-2 rounded-lg border border-border bg-secondary text-foreground font-medium hover:bg-secondary/80"
          >
            Add Tag
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Tags help you group topics like ATS, resume, interview, or job search.
        </p>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => removeTag(tag)}
                className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-sm text-primary"
              >
                <span>{tag}</span>
                <span aria-hidden="true">x</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Featured Image URL</label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isUploadingFeaturedImage}
            onClick={() => featuredImageUploadRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            {isUploadingFeaturedImage ? 'Uploading...' : 'Upload to Firebase Storage'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!featuredImage}
            onClick={clearFeaturedImage}
          >
            Remove Image
          </Button>
          <input
            ref={featuredImageUploadRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFeaturedImageUpload}
          />
        </div>
        <input
          {...featuredImageField}
          type="url"
          placeholder="https://example.com/featured-image.jpg"
          className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          onChange={(event) => {
            setImagePreviewFailed(false);
            const nextValue = event.target.value.trim();
            setFeaturedImageWarning(
              nextValue && isUnsupportedSharedImageUrl(nextValue)
                ? getUnsupportedImageUrlMessage(nextValue)
                : ''
            );
            featuredImageField.onChange(event);
          }}
        />
        <p className="text-xs text-muted-foreground">
          Recommended size: {FEATURED_IMAGE_RECOMMENDED_WIDTH} × {FEATURED_IMAGE_RECOMMENDED_HEIGHT}px. Use a direct image file URL, not a normal webpage link.
        </p>
        {featuredImageWarning ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {featuredImageWarning}
          </div>
        ) : null}
        {featuredImage && !imagePreviewFailed && (
          <div className="aspect-[1200/630] overflow-hidden rounded-lg border border-border bg-card">
            <img
              src={featuredImage}
              alt="Featured image preview"
              className="h-full w-full object-cover"
              onError={() => setImagePreviewFailed(true)}
            />
          </div>
        )}
        {featuredImage && imagePreviewFailed && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            This URL could not be previewed as an image. Make sure you pasted a direct image URL instead of a page link.
          </div>
        )}
        {errors.featuredImage && (
          <p className="text-destructive text-sm">{errors.featuredImage.message}</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-sm font-medium">Featured Image Alt Text</label>
          <input
            {...register('featuredImageAlt')}
            type="text"
            placeholder="Describe the image for accessibility and SEO"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="text-xs text-muted-foreground">Used as the image alt text and social image fallback label.</p>
          {errors.featuredImageAlt && (
            <p className="text-destructive text-sm">{errors.featuredImageAlt.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Featured Image Caption</label>
          <input
            {...register('featuredImageCaption')}
            type="text"
            placeholder="Optional caption shown below the featured image"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="text-xs text-muted-foreground">Displayed under the image on the public blog post.</p>
          {errors.featuredImageCaption && (
            <p className="text-destructive text-sm">{errors.featuredImageCaption.message}</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 space-y-5">
        <div>
          <h3 className="text-lg font-semibold text-foreground">SEO Settings</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            These fields help search engines and social previews show cleaner blog metadata.
          </p>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Meta Title</label>
          <input
            {...register('metaTitle')}
            type="text"
            placeholder="Optimized SEO title for search results"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="text-xs text-muted-foreground">Recommended: 50-70 characters.</p>
          {errors.metaTitle && (
            <p className="text-destructive text-sm">{errors.metaTitle.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Meta Description</label>
          <textarea
            {...register('metaDescription')}
            rows={3}
            placeholder="Short SEO description for search engines and sharing cards"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="text-xs text-muted-foreground">Recommended: up to 160 characters.</p>
          {errors.metaDescription && (
            <p className="text-destructive text-sm">{errors.metaDescription.message}</p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-foreground">Publishing status</p>
          <p className="text-xs text-muted-foreground">Drafts stay hidden from the public blog, homepage, sitemap, and related posts.</p>
        </div>
        <select
          {...register('status')}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary sm:w-44"
        >
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="submit"
          disabled={isSubmitting}
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-opacity-90 disabled:opacity-50 font-medium transition-all"
        >
          {isSubmitting ? 'Publishing...' : blogId ? 'Update & Publish' : 'Publish Post'}
        </button>
        <button
          type="button"
          onClick={handleSaveDraft}
          disabled={isSavingDraft}
          className="px-6 py-2 rounded-lg border border-border bg-background text-foreground hover:bg-secondary disabled:opacity-50 font-medium transition-all"
        >
          {isSavingDraft ? 'Saving Draft...' : 'Save Draft'}
        </button>
        <button
          type="button"
          onClick={() => router.push('/admin/blogs')}
          className="px-6 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 font-medium transition-all"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
