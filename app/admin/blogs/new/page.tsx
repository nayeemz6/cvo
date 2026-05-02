import { BlogForm } from '@/components/blog-form';

export default function NewBlogPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold font-serif text-foreground">
          Create New Blog Post
        </h1>
        <p className="text-muted-foreground mt-2">
          Add a new blog post to your platform
        </p>
      </div>

      <BlogForm />
    </div>
  );
}
