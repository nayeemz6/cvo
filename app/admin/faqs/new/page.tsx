import { FAQForm } from '@/components/faq-form';

export default function NewFAQPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl font-bold text-foreground">Create New FAQ</h1>
        <p className="mt-2 text-muted-foreground">
          Add a new frequently asked question to your site
        </p>
      </div>

      <FAQForm />
    </div>
  );
}
