'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { HeaderDynamic } from '@/components/header-dynamic';
import { FooterDynamic } from '@/components/footer-dynamic';
import { SiteFAQSection } from '@/components/site-faq-section';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { markdownSanitizeSchema } from '@/lib/markdown-sanitizer';

interface SitePageContentProps {
  slug: string;
  fallbackTitle: string;
  fallbackUpdatedLabel?: string;
  fallbackContent: string;
  allowFallback?: boolean;
}

interface StoredPage {
  title?: string;
  content?: string;
  metaTitle?: string;
  metaDescription?: string;
  updatedAt?: { toDate?: () => Date };
}

export function SitePageContent({
  slug,
  fallbackTitle,
  fallbackUpdatedLabel,
  fallbackContent,
  allowFallback = true,
}: SitePageContentProps) {
  const [page, setPage] = useState<StoredPage | null>(null);

  useEffect(() => {
    let active = true
    const fetchPage = async () => {
      try {
        const snapshot = await getDocs(query(collection(db, 'pages'), where('slug', '==', slug)));
        if (active && !snapshot.empty) {
          setPage(snapshot.docs[0].data() as StoredPage);
        }
      } catch (error) {
        console.error(`Error fetching page "${slug}":`, error);
      }
    };

    fetchPage();

    return () => {
      active = false
    }
  }, [slug]);

  const updatedLabel = useMemo(() => {
    if (page?.updatedAt?.toDate) {
      return `Last updated: ${page.updatedAt.toDate().toLocaleDateString()}`;
    }

    return fallbackUpdatedLabel;
  }, [fallbackUpdatedLabel, page?.updatedAt]);

  const pageTitle = page?.title || fallbackTitle;
  const pageContent = page?.content || fallbackContent;
  const pageExists = Boolean(page) || allowFallback;

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <>
              <h1 className="mb-2 font-serif text-4xl font-bold text-foreground">{pageTitle}</h1>
              {updatedLabel && <p className="text-muted-foreground">{updatedLabel}</p>}
            </>
          </div>
        </section>

        <section className="py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            {pageExists ? (
              <div data-color-mode="light" className="markdown-body rounded-2xl border border-border bg-card p-8 shadow-sm">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  rehypePlugins={[[rehypeRaw], [rehypeSanitize, markdownSanitizeSchema]]}
                  className="article-markdown max-w-none"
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
