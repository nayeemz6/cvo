import Link from 'next/link';
import type { Components } from 'react-markdown';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import { HeaderDynamic } from '@/components/header-dynamic';
import { FooterDynamic } from '@/components/footer-dynamic';
import { SiteFAQSection } from '@/components/site-faq-section';
import { Button } from '@/components/ui/button';
import type { CustomPageRecord } from '@/lib/page-visibility';

interface SitePageContentProps {
  page: CustomPageRecord | null;
  fallbackTitle: string;
  fallbackUpdatedLabel?: string;
  fallbackContent: string;
  allowFallback?: boolean;
}

function formatUpdatedLabel(value: unknown) {
  if (!value) return undefined;

  const date =
    value instanceof Date
      ? value
      : typeof value === 'object' && value !== null && 'toDate' in value && typeof value.toDate === 'function'
        ? value.toDate()
        : new Date(value as string | number);

  if (Number.isNaN(date.getTime())) return undefined;
  return `Last updated: ${date.toLocaleDateString('en-GB')}`;
}

const markdownComponents: Components = {
  h1: ({ children, ...props }) => <h2 {...props}>{children}</h2>,
};

export function SitePageContent({
  page,
  fallbackTitle,
  fallbackUpdatedLabel,
  fallbackContent,
  allowFallback = true,
}: SitePageContentProps) {
  const updatedLabel = formatUpdatedLabel(page?.updatedAt) || fallbackUpdatedLabel;
  const pageTitle = page?.title || fallbackTitle;
  const pageContent = page?.content || fallbackContent;
  const pageExists = Boolean(page) || allowFallback;

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <h1 className="mb-2 font-serif text-4xl font-bold text-foreground">{pageTitle}</h1>
            {updatedLabel && <p className="text-muted-foreground">{updatedLabel}</p>}
          </div>
        </section>

        <section className="py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            {pageExists ? (
              <div
                className="
                  article-markdown rounded-2xl border border-border bg-card p-6 text-base leading-7 shadow-sm sm:p-8
                  [&_h2]:mb-4 [&_h2]:mt-10 [&_h2]:scroll-mt-24 [&_h2]:font-serif [&_h2]:text-3xl [&_h2]:font-bold [&_h2]:leading-tight
                  [&_h2:first-child]:mt-0
                  [&_h3]:mb-3 [&_h3]:mt-8 [&_h3]:scroll-mt-24 [&_h3]:text-xl [&_h3]:font-semibold
                  [&_p]:my-4 [&_li]:my-1.5
                  [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4
                  [&_blockquote]:my-6 [&_blockquote]:border-l-4 [&_blockquote]:border-primary/30 [&_blockquote]:bg-muted/40 [&_blockquote]:px-5 [&_blockquote]:py-3 [&_blockquote]:italic
                  [&_pre]:my-6 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border [&_pre]:bg-muted/40 [&_pre]:p-4
                  [&_table]:my-6 [&_table]:w-full [&_table]:border-collapse
                  [&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left
                  [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2
                  [&_img]:my-6 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg
                "
              >
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  rehypePlugins={[rehypeRaw]}
                  components={markdownComponents}
                >
                  {pageContent}
                </ReactMarkdown>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card p-8 text-center">
                <h2 className="font-serif text-2xl font-bold text-foreground">Page Not Found</h2>
                <p className="mt-3 text-muted-foreground">This page has not been created yet in the admin panel.</p>
                <Button asChild className="mt-6">
                  <Link href="/">Back to Home</Link>
                </Button>
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  );
}
