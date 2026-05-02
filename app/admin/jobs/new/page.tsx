import { JobForm } from '@/components/job-form';

export default function NewJobPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold font-serif text-foreground">
          Create New Job
        </h1>
        <p className="text-muted-foreground mt-2">
          Add a new job listing to your platform
        </p>
      </div>

      <JobForm />
    </div>
  );
}
