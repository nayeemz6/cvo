'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, deleteDoc, doc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapManualJobRecord, normalizeManualJobStatus, sortManualJobs, type ManualJob, type JobStatus } from '@/lib/manual-jobs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface Job extends ManualJob {
  isPublished?: boolean;
  isArchived?: boolean;
  active?: boolean;
  job_id?: string;
  _id?: string;
}

type StatusFilter = JobStatus;

function getJobIdentity(job: Partial<Job>) {
  return (
    (typeof job.id === 'string' && job.id.trim()) ||
    (typeof job.slug === 'string' && job.slug.trim()) ||
    (typeof job.job_id === 'string' && job.job_id.trim()) ||
    (typeof job._id === 'string' && job._id.trim()) ||
    ''
  );
}

function normalizeJobRecord(job: Job): Job {
  return {
    ...job,
    status: normalizeManualJobStatus(job.status, job),
  };
}

export default function JobsManagementPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);
  const [jobPendingDelete, setJobPendingDelete] = useState<Job | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [selectedJobIds, setSelectedJobIds] = useState<string[]>([]);
  const [statusLoading, setStatusLoading] = useState<string | null>(null);
  const [activeStatus, setActiveStatus] = useState<StatusFilter>('published');

  const fetchJobs = useCallback(async () => {
    try {
      const snapshot = await getDocs(collection(db, 'jobs'));
      const items = sortManualJobs(
        snapshot.docs.map((item) => mapManualJobRecord(item.id, item.data() as Record<string, unknown>))
      ) as Job[];
      setJobs(items.map((job) => normalizeJobRecord(job)));
      setSelectedJobIds((current) => {
        const validIds = new Set(items.map((job) => getJobIdentity(job)).filter(Boolean));
        return current.filter((id) => validIds.has(id));
      });
    } catch (error) {
      console.error('Error fetching jobs:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void fetchJobs();
  }, [fetchJobs]);

  const stats = useMemo(
    () => ({
      total: jobs.length,
      published: jobs.filter((job) => job.status === 'published').length,
      draft: jobs.filter((job) => job.status === 'draft').length,
      archived: jobs.filter((job) => job.status === 'archived').length,
    }),
    [jobs]
  );

  const filteredJobs = useMemo(() => jobs.filter((job) => job.status === activeStatus), [jobs, activeStatus]);
  const filteredJobIds = useMemo(() => filteredJobs.map((job) => getJobIdentity(job)).filter(Boolean), [filteredJobs]);
  const selectedJobs = useMemo(
    () => jobs.filter((job) => selectedJobIds.includes(getJobIdentity(job))),
    [jobs, selectedJobIds]
  );
  const selectedFilteredCount = useMemo(
    () => filteredJobIds.filter((id) => selectedJobIds.includes(id)).length,
    [filteredJobIds, selectedJobIds]
  );
  const allFilteredSelected = filteredJobIds.length > 0 && selectedFilteredCount === filteredJobIds.length;

  const handleDelete = async () => {
    if (!jobPendingDelete) {
      return;
    }

    const jobId = getJobIdentity(jobPendingDelete);
    if (!jobId) {
      return;
    }

    setDeleteLoading(jobId);
    try {
      await deleteDoc(doc(db, 'jobs', jobId));
      setJobPendingDelete(null);
      await fetchJobs();
    } catch (error) {
      console.error('Error deleting job:', error);
    } finally {
      setDeleteLoading(null);
    }
  };

  const handleStatusUpdate = async (id: string, status: StatusFilter) => {
    setStatusLoading(id);
    try {
      await updateDoc(doc(db, 'jobs', id), {
        status,
        updatedAt: new Date(),
        ...(status === 'published' ? { publishedAt: new Date() } : {}),
        ...(status === 'archived' ? { archivedAt: new Date() } : { archivedAt: null }),
      });
      await fetchJobs();
    } catch (error) {
      console.error(`Error updating job status to ${status}:`, error);
    } finally {
      setStatusLoading(null);
    }
  };

  const toggleJobSelection = (jobId: string, selected: boolean) => {
    setSelectedJobIds((current) => {
      if (selected) {
        return current.includes(jobId) ? current : [...current, jobId];
      }

      return current.filter((id) => id !== jobId);
    });
  };

  const toggleAllFilteredJobs = (selected: boolean) => {
    setSelectedJobIds((current) => {
      if (!selected) {
        return current.filter((id) => !filteredJobIds.includes(id));
      }

      return Array.from(new Set([...current, ...filteredJobIds]));
    });
  };

  const handleBulkDelete = async () => {
    if (selectedJobIds.length === 0) {
      return;
    }

    setBulkDeleteLoading(true);

    try {
      await Promise.all(selectedJobIds.map((jobId) => deleteDoc(doc(db, 'jobs', jobId))));
      setSelectedJobIds([]);
      setBulkDeleteOpen(false);
      await fetchJobs();
    } catch (error) {
      console.error('Error deleting selected jobs:', error);
    } finally {
      setBulkDeleteLoading(false);
    }
  };

  const statusTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'published', label: 'Published' },
    { id: 'draft', label: 'Drafts' },
    { id: 'archived', label: 'Archived' },
  ];

  const getStatusBadgeClassName = (status?: Job['status']) => {
    switch (status) {
      case 'draft':
        return 'bg-amber-100 text-amber-800';
      case 'published':
        return 'bg-emerald-100 text-emerald-800';
      case 'archived':
        return 'bg-slate-200 text-slate-700';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <div className="space-y-6">
      <AlertDialog
        open={Boolean(jobPendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteLoading) {
            setJobPendingDelete(null);
          }
        }}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader className="space-y-3">
            <AlertDialogTitle className="font-serif text-2xl">Delete this job?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-6 text-muted-foreground">
              {jobPendingDelete ? (
                <>
                  <span className="font-medium text-foreground">{jobPendingDelete.title}</span> will be removed from
                  your job listings. This action cannot be undone.
                </>
              ) : (
                'This action cannot be undone.'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-muted-foreground">
            Deleting a published job will remove it from the live jobs pages immediately.
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deleteLoading)}>Keep job</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={Boolean(deleteLoading)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteLoading ? 'Deleting...' : 'Delete job'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!open && !bulkDeleteLoading) {
            setBulkDeleteOpen(false);
          }
        }}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader className="space-y-3">
            <AlertDialogTitle className="font-serif text-2xl">
              Delete {selectedJobIds.length} selected job{selectedJobIds.length === 1 ? '' : 's'}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-6 text-muted-foreground">
              The selected jobs will be permanently removed from Firebase. Published jobs will disappear from the live jobs pages immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-48 overflow-y-auto rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-muted-foreground">
            <ul className="space-y-1">
              {selectedJobs.slice(0, 8).map((job) => (
                <li key={getJobIdentity(job)} className="truncate">
                  {job.title || getJobIdentity(job)}
                </li>
              ))}
            </ul>
            {selectedJobs.length > 8 ? (
              <p className="mt-2 font-medium text-foreground">
                +{selectedJobs.length - 8} more
              </p>
            ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleteLoading}>Keep jobs</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleBulkDelete}
              disabled={bulkDeleteLoading || selectedJobIds.length === 0}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {bulkDeleteLoading ? 'Deleting...' : 'Delete selected'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold font-serif text-foreground">Manage Jobs</h1>
          <p className="text-muted-foreground mt-2">Review drafts, publish approved jobs, and manage live listings.</p>
        </div>
        <Link
          href="/admin/jobs/new"
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-opacity-90 font-medium transition-all"
        >
          + New Job
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {statusTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveStatus(tab.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              activeStatus === tab.id ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground hover:bg-opacity-80'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex items-center gap-3 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={allFilteredSelected}
            onChange={(event) => toggleAllFilteredJobs(event.target.checked)}
            disabled={filteredJobIds.length === 0}
            className="h-4 w-4 rounded border-border"
          />
          Select all {activeStatus} jobs
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">
            {selectedJobIds.length} selected
          </span>
          {selectedJobIds.length > 0 ? (
            <button
              type="button"
              onClick={() => setSelectedJobIds([])}
              className="rounded-lg bg-secondary px-3 py-2 text-sm font-medium text-foreground transition-all hover:bg-opacity-80"
            >
              Clear selection
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setBulkDeleteOpen(true)}
            disabled={selectedJobIds.length === 0 || bulkDeleteLoading}
            className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
          >
            Delete selected
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Jobs</p>
          <p className="mt-2 text-3xl font-bold text-foreground">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
          <p className="text-sm text-emerald-700 dark:text-emerald-300">Published</p>
          <p className="mt-2 text-3xl font-bold text-emerald-900 dark:text-emerald-100">{stats.published}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/50 dark:bg-amber-950/30">
          <p className="text-sm text-amber-700 dark:text-amber-300">Draft</p>
          <p className="mt-2 text-3xl font-bold text-amber-900 dark:text-amber-100">{stats.draft}</p>
        </div>
        <div className="rounded-xl border border-slate-300 bg-slate-100/80 p-5 dark:border-slate-800 dark:bg-slate-950/30">
          <p className="text-sm text-slate-700 dark:text-slate-300">Archived</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">{stats.archived}</p>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12">
          <p className="text-muted-foreground">Loading jobs...</p>
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="text-center py-12 bg-card border border-border rounded-lg">
          <p className="text-muted-foreground mb-4">No {activeStatus} jobs</p>
          <Link href="/admin/jobs/new" className="text-primary hover:underline font-medium">
            Create your first job
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredJobs.map((job) => {
            const normalizedStatus = normalizeManualJobStatus(job.status, job);
            const jobTypeLabel = job.jobTypes.length > 0 ? job.jobTypes.join(', ') : job.jobType || job.type || 'Not set';
            const identity = getJobIdentity(job);

            return (
              <div key={identity} className="bg-card border border-border rounded-lg p-6 hover:border-primary transition-all">
                <div className="flex items-start justify-between gap-4">
                  <label className="mt-1 flex shrink-0 items-center" aria-label={`Select ${job.title}`}>
                    <input
                      type="checkbox"
                      checked={selectedJobIds.includes(identity)}
                      onChange={(event) => toggleJobSelection(identity, event.target.checked)}
                      className="h-4 w-4 rounded border-border"
                    />
                  </label>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-xl font-bold text-foreground">{job.title}</h3>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${getStatusBadgeClassName(normalizedStatus)}`}>
                        {normalizedStatus}
                      </span>
                    </div>
                    <p className="text-muted-foreground">{job.company}</p>
                    <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground">
                      <span>{job.location}</span>
                      <span>{jobTypeLabel}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 justify-end">
                    {normalizedStatus === 'draft' ? (
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(identity, 'published')}
                        disabled={statusLoading === identity}
                        className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-opacity-90 disabled:opacity-50 text-sm font-medium transition-all"
                      >
                        {statusLoading === identity ? 'Publishing...' : 'Publish'}
                      </button>
                    ) : null}
                    {normalizedStatus === 'published' ? (
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(identity, 'archived')}
                        disabled={statusLoading === identity}
                        className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 disabled:opacity-50 text-sm font-medium transition-all"
                      >
                        {statusLoading === identity ? 'Updating...' : 'Archive'}
                      </button>
                    ) : null}
                    {normalizedStatus === 'archived' ? (
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(identity, 'draft')}
                        disabled={statusLoading === identity}
                        className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 disabled:opacity-50 text-sm font-medium transition-all"
                      >
                        {statusLoading === identity ? 'Updating...' : 'Move to Draft'}
                      </button>
                    ) : null}
                    <Link
                      href={`/admin/jobs/${identity}`}
                      className="px-4 py-2 bg-secondary text-foreground rounded-lg hover:bg-opacity-80 text-sm font-medium transition-all"
                    >
                      Edit
                    </Link>
                    <button
                      type="button"
                      onClick={() => setJobPendingDelete(job)}
                      disabled={deleteLoading === identity}
                      className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-opacity-90 disabled:opacity-50 text-sm font-medium transition-all"
                    >
                      {deleteLoading === identity ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
