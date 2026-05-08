'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { jobSchema, type JobInput } from '@/lib/schemas';
import { useRef, useState } from 'react';
import { ImagePlus, Link2 } from 'lucide-react';
import { JOB_CATEGORY_OPTIONS, JOB_SUBCATEGORY_OPTIONS, PREMIUM_CATEGORY_DEFINITIONS, normalizeCategoryId } from '@/lib/premium';
import { Button } from '@/components/ui/button';
import { MarkdownInsertDialog } from '@/components/markdown-insert-dialog';
import { notifyOptedInUsersAboutJob } from '@/lib/notifications';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { slugifyJobTitle } from '@/lib/manual-jobs';
import { getErrorMessage } from '@/lib/api-utils';

const MDEditor = dynamic(() => import('@uiw/react-md-editor'), { ssr: false });

interface JobFormProps {
  initialData?: Partial<JobInput> & {
    id?: string
    status?: string
    type?: string
    jobType?: string
    publishedAt?: unknown
  };
  jobId?: string;
}

function buildLinkMarkup(text: string, url: string, openInNewTab: boolean) {
  if (openInNewTab) {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  }

  return `[${text}](${url})`;
}

export function JobForm({ initialData, jobId }: JobFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [jobTypeInput, setJobTypeInput] = useState('');
  const [subcategorySelectValue, setSubcategorySelectValue] = useState('');
  const [customSubcategoryInput, setCustomSubcategoryInput] = useState('');
  const descriptionEditorWrapperRef = useRef<HTMLDivElement | null>(null);
  const [markdownDialogMode, setMarkdownDialogMode] = useState<'link' | 'image' | null>(null);
  const [markdownDialogDefaultText, setMarkdownDialogDefaultText] = useState('');

  const jobTypeSuggestions = ['Full-time', 'Part-time', 'Contract', 'Remote', 'Internship', 'Hybrid'];
  const normalizedInitialData = {
    ...initialData,
    requirements: initialData?.requirements || [],
    benefits: initialData?.benefits || [],
    tags: initialData?.tags || [],
    subcategories: initialData?.subcategories || [],
    jobTypes: initialData?.jobTypes || (initialData?.jobType ? [initialData.jobType] : initialData?.type ? [initialData.type] : []),
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
    getValues,
  } = useForm<JobInput>({
    resolver: zodResolver(jobSchema),
    defaultValues: normalizedInitialData,
  });

  const requirementsValue = watch('requirements') || [];
  const benefitsValue = watch('benefits') || [];
  const tagsValue = watch('tags') || [];
  const subcategoriesValue = watch('subcategories') || [];
  const jobTypesValue = watch('jobTypes') || [];
  const selectedCategory = normalizeCategoryId(watch('category'));
  const subcategorySuggestions = JOB_SUBCATEGORY_OPTIONS[selectedCategory] || [];

  const addTag = () => {
    const nextTag = tagInput.trim();

    if (!nextTag) return;

    if (!tagsValue.includes(nextTag)) {
      setValue('tags', [...tagsValue, nextTag], { shouldValidate: true, shouldDirty: true });
    }

    setTagInput('');
  };

  const removeTag = (tagToRemove: string) => {
    setValue(
      'tags',
      tagsValue.filter((tag) => tag !== tagToRemove),
      { shouldValidate: true, shouldDirty: true }
    );
  };

  const addSubcategory = (value: string) => {
    const nextSubcategory = value.trim();

    if (!nextSubcategory) return;

    if (!subcategoriesValue.includes(nextSubcategory)) {
      setValue('subcategories', [...subcategoriesValue, nextSubcategory], {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
  };

  const removeSubcategory = (subcategoryToRemove: string) => {
    setValue(
      'subcategories',
      subcategoriesValue.filter((subcategory) => subcategory !== subcategoryToRemove),
      { shouldValidate: true, shouldDirty: true }
    );
  };

  const addJobType = () => {
    const nextJobType = jobTypeInput.trim();

    if (!nextJobType) return;

    if (!jobTypesValue.includes(nextJobType)) {
      setValue('jobTypes', [...jobTypesValue, nextJobType], {
        shouldValidate: true,
        shouldDirty: true,
      });
    }

    setJobTypeInput('');
  };

  const removeJobType = (jobTypeToRemove: string) => {
    setValue(
      'jobTypes',
      jobTypesValue.filter((jobType) => jobType !== jobTypeToRemove),
      { shouldValidate: true, shouldDirty: true }
    );
  };

  const insertIntoDescription = (snippet: string) => {
    const currentValue = getValues('description') || '';
    const textarea = descriptionEditorWrapperRef.current?.querySelector('textarea');

    if (!textarea) {
      const separator = currentValue.trim().length > 0 ? '\n\n' : '';
      setValue('description', `${currentValue}${separator}${snippet}`, {
        shouldValidate: true,
        shouldDirty: true,
      });
      return;
    }

    const start = textarea.selectionStart ?? currentValue.length;
    const end = textarea.selectionEnd ?? currentValue.length;
    const nextValue = `${currentValue.slice(0, start)}${snippet}${currentValue.slice(end)}`;
    const nextCursor = start + snippet.length;

    setValue('description', nextValue, {
      shouldValidate: true,
      shouldDirty: true,
    });

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleInsertDescriptionLink = () => {
    const textarea = descriptionEditorWrapperRef.current?.querySelector('textarea');
    const currentValue = getValues('description') || '';
    const selectedText =
      textarea && textarea.selectionStart !== textarea.selectionEnd
        ? currentValue.slice(textarea.selectionStart, textarea.selectionEnd)
        : '';
    setMarkdownDialogDefaultText(selectedText || 'Read more');
    setMarkdownDialogMode('link');
  };

  const handleInsertDescriptionImage = () => {
    setMarkdownDialogDefaultText('Job image');
    setMarkdownDialogMode('image');
  };

  const onSubmit = async (data: JobInput) => {
    setIsSubmitting(true);
    setSubmitError('');

    try {
      const normalizedCategory = normalizeCategoryId(data.category);
      const normalizedJobTypes = data.jobTypes.map((value) => value.trim()).filter(Boolean);
      const slug = slugifyJobTitle(data.title);
      const nextStatus = (initialData?.status as string) || 'published';
      const basePayload = {
        ...(initialData || {}),
        title: data.title.trim(),
        company: data.company.trim(),
        location: data.location.trim(),
        category: normalizedCategory,
        subcategories: (data.subcategories || []).map((value) => value.trim()).filter(Boolean),
        tags: (data.tags || []).map((value) => value.trim()).filter(Boolean),
        salary: data.salary?.trim() || null,
        benefits: (data.benefits || []).map((value) => value.trim()).filter(Boolean),
        jobTypes: normalizedJobTypes,
        jobType: normalizedJobTypes[0] || '',
        type: normalizedJobTypes[0] || '',
        experience: data.experience.trim(),
        description: data.description,
        requirements: data.requirements.map((value) => value.trim()).filter(Boolean),
        applyUrl: data.applyUrl.trim(),
        slug,
        status: nextStatus,
        updatedAt: serverTimestamp(),
        ...(nextStatus === 'published' && !initialData?.publishedAt ? { publishedAt: serverTimestamp() } : {}),
      };

      let savedJob: { title: string; company: string; location: string; slug: string; category: string };

      if (jobId) {
        await setDoc(doc(db, 'jobs', jobId), basePayload, { merge: true });
        savedJob = {
          title: basePayload.title,
          company: basePayload.company,
          location: basePayload.location,
          slug: basePayload.slug,
          category: basePayload.category,
        };
      } else {
        const docRef = await addDoc(collection(db, 'jobs'), {
          ...basePayload,
          createdAt: serverTimestamp(),
          publishedAt: nextStatus === 'published' ? serverTimestamp() : null,
        });
        savedJob = {
          title: basePayload.title,
          company: basePayload.company,
          location: basePayload.location,
          slug: basePayload.slug || docRef.id,
          category: basePayload.category,
        };
      }

      if (!jobId) {
        try {
          const notificationResult = await notifyOptedInUsersAboutJob({
            title: savedJob.title,
            company: savedJob.company,
            location: savedJob.location,
            slug: savedJob.slug,
            category: savedJob.category,
          });

          if (notificationResult.queued > 0) {
            console.info(`[jobs] queued ${notificationResult.queued} job alert notification(s) via ${notificationResult.mode}`);
          }
        } catch (notificationError) {
          console.error('[jobs] Unable to queue job alert notifications:', notificationError);
        }
      }

      router.push('/admin/jobs');
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to save job');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 max-w-4xl">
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
            insertIntoDescription(
              markdownDialogMode === 'link'
                ? buildLinkMarkup(text, url, openInNewTab)
                : `![${text}](${url})`
            );
          }}
        />
      ) : null}

      {submitError && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-destructive rounded-lg p-4">
          <p className="text-destructive text-sm">{submitError}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="block text-sm font-medium">Job Title *</label>
          <input
            {...register('title')}
            type="text"
            placeholder="Senior Developer"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.title && (
            <p className="text-destructive text-sm">{errors.title.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Company *</label>
          <input
            {...register('company')}
            type="text"
            placeholder="Tech Company Inc"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.company && (
            <p className="text-destructive text-sm">{errors.company.message}</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="block text-sm font-medium">Location *</label>
          <input
            {...register('location')}
            type="text"
            placeholder="New York, NY"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.location && (
            <p className="text-destructive text-sm">{errors.location.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Category *</label>
          <select
            {...register('category')}
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            defaultValue={normalizedInitialData.category || ''}
          >
            <option value="" disabled>
              Select a category
            </option>
            <optgroup label="Premium Categories">
              {PREMIUM_CATEGORY_DEFINITIONS.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Free Categories">
              {JOB_CATEGORY_OPTIONS.filter(
                (category) => !PREMIUM_CATEGORY_DEFINITIONS.some((premiumCategory) => premiumCategory.id === category.id)
              ).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </optgroup>
          </select>
          {errors.category && (
            <p className="text-destructive text-sm">{errors.category.message}</p>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="space-y-1">
          <label className="block text-sm font-medium">Subcategories (Optional)</label>
          <p className="text-sm text-muted-foreground">
            Add multiple subcategories for the selected category to make premium and niche job browsing more precise.
          </p>
        </div>
        {selectedCategory ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <select
              value={subcategorySelectValue}
              onChange={(event) => setSubcategorySelectValue(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Select a subcategory</option>
              {subcategorySuggestions.map((subcategory) => (
                <option key={subcategory} value={subcategory}>
                  {subcategory}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                addSubcategory(subcategorySelectValue)
                setSubcategorySelectValue('')
              }}
              disabled={!subcategorySelectValue}
              className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium disabled:opacity-60"
            >
              Add Selected
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
            Select a category first to see available subcategories.
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <input
            value={customSubcategoryInput}
            onChange={(event) => setCustomSubcategoryInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addSubcategory(customSubcategoryInput);
                setCustomSubcategoryInput('');
              }
            }}
            type="text"
            placeholder="Add a custom subcategory"
            disabled={!selectedCategory}
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => {
              addSubcategory(customSubcategoryInput)
              setCustomSubcategoryInput('')
            }}
            disabled={!selectedCategory || !customSubcategoryInput.trim()}
            className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium disabled:opacity-60"
          >
            Add Custom
          </button>
        </div>
        {subcategorySuggestions.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            Suggestions: {subcategorySuggestions.slice(0, 6).join(', ')}
            {subcategorySuggestions.length > 6 ? '...' : ''}
          </p>
        ) : null}
        {subcategoriesValue.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {subcategoriesValue.map((subcategory) => (
              <button
                key={subcategory}
                type="button"
                onClick={() => removeSubcategory(subcategory)}
                className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-sm text-primary"
              >
                <span>{subcategory}</span>
                <span aria-hidden="true">x</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <label className="block text-sm font-medium">Job Types *</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={jobTypeInput}
            onChange={(event) => setJobTypeInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addJobType();
              }
            }}
            list="job-type-suggestions"
            type="text"
            placeholder="Add a job type and press Enter"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <datalist id="job-type-suggestions">
            {jobTypeSuggestions.map((jobType) => (
              <option key={jobType} value={jobType} />
            ))}
          </datalist>
          <button
            type="button"
            onClick={addJobType}
            className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium"
          >
            Add Type
          </button>
        </div>
        {jobTypesValue.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {jobTypesValue.map((jobType) => (
              <button
                key={jobType}
                type="button"
                onClick={() => removeJobType(jobType)}
                className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-sm text-primary"
              >
                <span>{jobType}</span>
                <span aria-hidden="true">x</span>
              </button>
            ))}
          </div>
        )}
        {errors.jobTypes && (
          <p className="text-destructive text-sm">{errors.jobTypes.message}</p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="block text-sm font-medium">Experience Level *</label>
          <input
            {...register('experience')}
            type="text"
            placeholder="3-5 years"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {errors.experience && (
            <p className="text-destructive text-sm">{errors.experience.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium">Salary (Optional)</label>
          <input
            {...register('salary')}
            type="text"
            placeholder="$80,000 - $120,000"
            className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Description *</label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleInsertDescriptionLink}>
            <Link2 className="h-4 w-4" />
            Insert Link
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleInsertDescriptionImage}>
            <ImagePlus className="h-4 w-4" />
            Insert Image
          </Button>
        </div>
        <div data-color-mode="light" ref={descriptionEditorWrapperRef}>
          <MDEditor
            value={watch('description') || ''}
            onChange={(value) =>
              setValue('description', value || '', { shouldValidate: true, shouldDirty: true })
            }
            preview="edit"
            height={320}
            textareaProps={{
              placeholder: 'Detailed job description...',
            }}
          />
        </div>
        {errors.description && (
          <p className="text-destructive text-sm">{errors.description.message}</p>
        )}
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
            className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium"
          >
            Add Tag
          </button>
        </div>
        {tagsValue.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {tagsValue.map((tag) => (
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
        <label className="block text-sm font-medium">Requirements *</label>
        <div className="space-y-2">
          {requirementsValue.map((_, index) => (
            <div key={index} className="flex gap-2">
              <input
                {...register(`requirements.${index}`)}
                type="text"
                placeholder="e.g., 3+ years experience"
                className="flex-1 px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => {
                  const newReqs = requirementsValue.filter((_, i) => i !== index);
                  setValue('requirements', newReqs);
                }}
                className="px-3 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-opacity-90 text-sm"
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setValue('requirements', [...requirementsValue, '']);
            }}
            className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium"
          >
            + Add Requirement
          </button>
        </div>
        {errors.requirements && (
          <p className="text-destructive text-sm">{errors.requirements.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Benefits (Optional)</label>
        <div className="space-y-2">
          {benefitsValue.map((_, index) => (
            <div key={index} className="flex gap-2">
              <input
                {...register(`benefits.${index}`)}
                type="text"
                placeholder="e.g., Health Insurance"
                className="flex-1 px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => {
                  const newBenefits = benefitsValue.filter((_, i) => i !== index);
                  setValue('benefits', newBenefits);
                }}
                className="px-3 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-opacity-90 text-sm"
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setValue('benefits', [...benefitsValue, '']);
            }}
            className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium"
          >
            + Add Benefit
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium">Apply URL *</label>
        <input
          {...register('applyUrl')}
          type="url"
          placeholder="https://example.com/apply"
          className="w-full px-4 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.applyUrl && (
          <p className="text-destructive text-sm">{errors.applyUrl.message}</p>
        )}
      </div>

      <div className="flex gap-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-opacity-90 disabled:opacity-50 font-medium transition-all"
        >
          {isSubmitting ? 'Saving...' : jobId ? 'Update Job' : 'Create Job'}
        </button>
        <button
          type="button"
          onClick={() => router.push('/admin/jobs')}
          className="px-6 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 font-medium transition-all"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
