'use client';

import { AuthProvider } from '@/contexts/auth-context';
import { AuthGuard } from '@/components/auth-guard';
import { AdminSidebar } from '@/components/admin-sidebar';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

type AdminThemeMode = 'light' | 'dark';
type AdminAccent = 'green' | 'blue' | 'purple' | 'rose';

const ADMIN_THEME_MODE_KEY = 'cvoptimizer-admin-theme-mode';
const ADMIN_ACCENT_KEY = 'cvoptimizer-admin-accent';

function readThemeMode(value: string | null): AdminThemeMode {
  return value === 'dark' ? 'dark' : 'light';
}

function readAccent(value: string | null): AdminAccent {
  return value === 'blue' || value === 'purple' || value === 'rose' ? value : 'green';
}

function AdminLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<AdminThemeMode>('light');
  const [accent, setAccent] = useState<AdminAccent>('green');

  useEffect(() => {
    setThemeMode(readThemeMode(window.localStorage.getItem(ADMIN_THEME_MODE_KEY)));
    setAccent(readAccent(window.localStorage.getItem(ADMIN_ACCENT_KEY)));
  }, []);

  const updateThemeMode = (nextMode: AdminThemeMode) => {
    setThemeMode(nextMode);
    window.localStorage.setItem(ADMIN_THEME_MODE_KEY, nextMode);
  };

  const updateAccent = (nextAccent: AdminAccent) => {
    setAccent(nextAccent);
    window.localStorage.setItem(ADMIN_ACCENT_KEY, nextAccent);
  };
  
  // Check if we're on the login page
  const isLoginPage = pathname === '/admin/login';

  // On login page, render children without sidebar
  if (isLoginPage) {
    return <>{children}</>;
  }

  return (
    <AuthGuard>
      <div className={`admin-shell admin-accent-${accent} ${themeMode === 'dark' ? 'dark' : ''} flex min-h-screen bg-background text-foreground`}>
        <AdminSidebar
          className="hidden lg:flex"
          themeMode={themeMode}
          accent={accent}
          onThemeModeChange={updateThemeMode}
          onAccentChange={updateAccent}
        />
        <div className="flex min-h-screen min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur lg:hidden">
            <div className="flex items-center justify-between px-3 py-3">
              <div>
                <p className="font-serif text-base font-bold text-primary">CVOPTIMIZER</p>
                <p className="text-[11px] text-muted-foreground">Admin Panel</p>
              </div>
              <div className="flex items-center gap-2">
                <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
                  <SheetTrigger asChild>
                    <Button variant="outline" size="icon" aria-label="Open admin menu">
                      <Menu className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="left"
                    className={`admin-shell admin-accent-${accent} ${
                      themeMode === 'dark' ? 'dark' : ''
                    } w-[88vw] max-w-[320px] border-border bg-background p-0 text-foreground`}
                    aria-describedby="admin-nav-description"
                  >
                    <SheetHeader className="sr-only">
                      <SheetTitle>Admin Navigation</SheetTitle>
                      <SheetDescription id="admin-nav-description">
                        Navigate between admin sections on mobile.
                      </SheetDescription>
                    </SheetHeader>
                    <AdminSidebar
                      className="min-h-full w-full border-r-0"
                      onNavigate={() => setSidebarOpen(false)}
                      themeMode={themeMode}
                      accent={accent}
                      onThemeModeChange={updateThemeMode}
                      onAccentChange={updateAccent}
                    />
                  </SheetContent>
                </Sheet>
              </div>
            </div>
          </header>

          <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
            <div className="min-w-0 p-3 sm:p-6 lg:p-8">
              {children}
            </div>
          </main>
        </div>
      </div>
    </AuthGuard>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthProvider>
      <AdminLayoutContent>{children}</AdminLayoutContent>
    </AuthProvider>
  );
}
