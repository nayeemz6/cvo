import { PageForm } from '@/components/page-form';

export default function NewPagePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl font-bold text-foreground">Create New Page</h1>
        <p className="mt-2 text-muted-foreground">Add a new legal or custom content page.</p>
      </div>

      <PageForm />
    </div>
  );
}
