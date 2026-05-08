'use client';

import { use, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { JobForm } from '@/components/job-form';
import { db } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';

interface EditJobPageProps {
  params: Promise<{ id: string }>;
}

export default function EditJobPage({ params }: EditJobPageProps) {
  const { id } = use(params);
  const [job, setJob] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchJob = async () => {
      try {
        const snapshot = await getDoc(doc(db, 'jobs', id));

        if (!snapshot.exists()) {
          throw new Error('Job not found');
        }

        setJob({ id: snapshot.id, ...snapshot.data() });
      } catch (err) {
        setError(getErrorMessage(err) || 'Failed to fetch job');
      } finally {
        setLoading(false);
      }
    };

    void fetchJob();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-muted-foreground">Loading job...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 dark:bg-red-900/20 border border-destructive rounded-lg p-4">
        <p className="text-destructive">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold font-serif text-foreground">Edit Job</h1>
        <p className="text-muted-foreground mt-2">Update the job listing details</p>
      </div>

      {job && <JobForm initialData={job} jobId={id} />}
    </div>
  );
}
