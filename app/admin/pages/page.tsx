'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { BUILT_IN_PAGES, getDefaultBuiltInPageVisibility, type BuiltInPageVisibility } from '@/lib/page-visibility-config';

interface SitePage {
  id: string;
  title: string;
  slug: string;
  enabled?: boolean;
  updatedAt?: { toDate?: () => Date };
}

export default function PagesManagementPage() {
  const [pages, setPages] = useState<SitePage[]>([]);
  const [builtInVisibility, setBuiltInVisibility] = useState<BuiltInPageVisibility>(getDefaultBuiltInPageVisibility());
  const [loading, setLoading] = useState(true);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);
  const [toggleLoading, setToggleLoading] = useState<string | null>(null);

  const fetchPages = async () => {
    try {
      const [snapshot, visibilitySnapshot] = await Promise.all([
        getDocs(query(collection(db, 'pages'))),
        getDoc(doc(db, 'site_config', 'page_visibility')),
      ]);
      const data = snapshot.docs.map((page) => ({ id: page.id, ...page.data() })) as SitePage[];
      const nextBuiltInVisibility = visibilitySnapshot.exists()
        ? {
            ...getDefaultBuiltInPageVisibility(),
            ...((visibilitySnapshot.data()?.builtIn as Partial<BuiltInPageVisibility> | undefined) || {}),
          }
        : getDefaultBuiltInPageVisibility();

      setBuiltInVisibility(nextBuiltInVisibility);
      setPages(
        data.sort((a, b) => {
          const aDate = a.updatedAt?.toDate?.()?.getTime?.() || 0;
          const bDate = b.updatedAt?.toDate?.()?.getTime?.() || 0;
          return bDate - aDate;
        })
      );
    } catch (error) {
      console.error('Error fetching pages:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const handleBuiltInToggle = async (pageId: keyof BuiltInPageVisibility, enabled: boolean) => {
    setToggleLoading(`built-in:${pageId}`);

    try {
      const nextVisibility = {
        ...builtInVisibility,
        [pageId]: enabled,
      };

      await setDoc(
        doc(db, 'site_config', 'page_visibility'),
        { builtIn: nextVisibility, updatedAt: new Date() },
        { merge: true }
      );

      setBuiltInVisibility(nextVisibility);
    } catch (error) {
      console.error('Error updating built-in page visibility:', error);
    } finally {
      setToggleLoading(null);
    }
  };

  const handleCustomPageToggle = async (id: string, enabled: boolean) => {
    setToggleLoading(`custom:${id}`);

    try {
      await updateDoc(doc(db, 'pages', id), {
        enabled,
        updatedAt: new Date(),
      });

      setPages((currentPages) =>
        currentPages.map((page) => (page.id === id ? { ...page, enabled } : page))
      );
    } catch (error) {
      console.error('Error updating custom page visibility:', error);
    } finally {
      setToggleLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this page?')) return;

    setDeleteLoading(id);

    try {
      await deleteDoc(doc(db, 'pages', id));
      setPages((currentPages) => currentPages.filter((page) => page.id !== id));
    } catch (error) {
      console.error('Error deleting page:', error);
    } finally {
      setDeleteLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-serif text-4xl font-bold text-foreground">Manage Pages</h1>
          <p className="mt-2 text-muted-foreground">
            Turn built-in pages on or off, and manage custom content pages. Disabled pages are hidden from the frontend and blocked by direct URL.
          </p>
        </div>
        <Link
          href="/admin/pages/new"
          className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90"
        >
          + New Page
        </Link>
      </div>

      {loading ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-muted-foreground">
          Loading pages...
        </div>
      ) : (
        <div className="space-y-8">
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Built-in Pages</h2>
              <p className="mt-1 text-sm text-muted-foreground">These control the main frontend routes.</p>
            </div>
            <div className="space-y-4">
              {BUILT_IN_PAGES.map((page) => {
                const enabled = builtInVisibility[page.id] !== false;
                return (
                  <div key={page.id} className="rounded-lg border border-border bg-card p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-xl font-bold text-foreground">{page.title}</h3>
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
                            {enabled ? 'Enabled' : 'Hidden'}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                          <span>Route: {page.path}</span>
                          <span>{page.description}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBuiltInToggle(page.id, !enabled)}
                        disabled={toggleLoading === `built-in:${page.id}`}
                        className={`rounded-lg px-4 py-2 text-sm font-medium transition-all disabled:opacity-50 ${enabled ? 'bg-secondary text-foreground hover:bg-secondary/80' : 'bg-primary text-primary-foreground hover:bg-primary/90'}`}
                      >
                        {toggleLoading === `built-in:${page.id}` ? 'Saving...' : enabled ? 'Turn Off' : 'Turn On'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Custom Pages</h2>
              <p className="mt-1 text-sm text-muted-foreground">Create and manage legal or custom content pages.</p>
            </div>

            {pages.length === 0 ? (
              <div className="rounded-lg border border-border bg-card py-12 text-center">
                <p className="mb-4 text-muted-foreground">No pages created yet.</p>
                <Link href="/admin/pages/new" className="font-medium text-primary hover:underline">
                  Create your first page
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {pages.map((page) => {
                  const enabled = page.enabled !== false;
                  return (
                    <div key={page.id} className="rounded-lg border border-border bg-card p-6 transition-all hover:border-primary">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-3">
                            <h3 className="text-xl font-bold text-foreground">{page.title}</h3>
                            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
                              {enabled ? 'Enabled' : 'Hidden'}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                            <span>Slug: /{page.slug}</span>
                            {page.updatedAt?.toDate && <span>Updated: {page.updatedAt.toDate().toLocaleDateString()}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCustomPageToggle(page.id, !enabled)}
                            disabled={toggleLoading === `custom:${page.id}`}
                            className={`rounded-lg px-4 py-2 text-sm font-medium transition-all disabled:opacity-50 ${enabled ? 'bg-secondary text-foreground hover:bg-secondary/80' : 'bg-primary text-primary-foreground hover:bg-primary/90'}`}
                          >
                            {toggleLoading === `custom:${page.id}` ? 'Saving...' : enabled ? 'Turn Off' : 'Turn On'}
                          </button>
                          <Link
                            href={`/admin/pages/${page.id}`}
                            className="rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-foreground transition-all hover:bg-opacity-80"
                          >
                            Edit
                          </Link>
                          <button
                            onClick={() => handleDelete(page.id)}
                            disabled={deleteLoading === page.id}
                            className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
                          >
                            {deleteLoading === page.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
