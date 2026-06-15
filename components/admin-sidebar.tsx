'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  BadgeHelp,
  BookOpenText,
  FileText,
  Globe,
  Home,
  Info,
  LayoutTemplate,
  LogOut,
  Mail,
  Megaphone,
  Moon,
  SlidersHorizontal,
  Settings2,
  Server,
  Sun,
  Users,
  BriefcaseBusiness,
  BarChart3,
  Crown,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';

const menuItems = [
  { label: 'Dashboard', href: '/admin/dashboard', icon: BarChart3 },
  { label: 'Homepage', href: '/admin/homepage', icon: Home },
  { label: 'About', href: '/admin/about', icon: Info },
  { label: 'Contact', href: '/admin/contact', icon: Mail },
  { label: 'Jobs', href: '/admin/jobs', icon: BriefcaseBusiness },
  { label: 'Blogs', href: '/admin/blogs', icon: BookOpenText },
  { label: 'Pages', href: '/admin/pages', icon: FileText },
  { label: 'Users', href: '/admin/users', icon: Users },
  { label: 'Premium', href: '/admin/premium', icon: Crown },
  { label: 'Tools', href: '/admin/tools', icon: Wrench },
  { label: 'App Settings', href: '/admin/app-settings', icon: SlidersHorizontal },
  { label: 'SMTP Server', href: '/admin/smtp-server', icon: Server },
  { label: 'Shop', href: '/admin/mobile-app', icon: ShoppingBag },
  { label: 'FAQs', href: '/admin/faqs', icon: BadgeHelp },
  { label: 'Ads', href: '/admin/ads', icon: Megaphone },
  { label: 'Sidebar Widgets', href: '/admin/layout-widgets', icon: LayoutTemplate },
  { label: 'Layout Settings', href: '/admin/layout-settings', icon: Settings2 },
];

interface AdminSidebarProps {
  className?: string;
  onNavigate?: () => void;
  themeMode?: 'light' | 'dark';
  accent?: 'green' | 'blue' | 'purple' | 'rose';
  onThemeModeChange?: (mode: 'light' | 'dark') => void;
  onAccentChange?: (accent: 'green' | 'blue' | 'purple' | 'rose') => void;
}

const accentOptions = [
  { value: 'green', label: 'Green', className: 'bg-[#0E7A39]' },
  { value: 'blue', label: 'Blue', className: 'bg-[#2563EB]' },
  { value: 'purple', label: 'Purple', className: 'bg-[#7C3AED]' },
  { value: 'rose', label: 'Rose', className: 'bg-[#BE123C]' },
] as const;

export function AdminSidebar({
  className,
  onNavigate,
  themeMode = 'light',
  accent = 'green',
  onThemeModeChange,
  onAccentChange,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const { logout } = useAuth();
  const [isLogoutLoading, setIsLogoutLoading] = useState(false);

  const handleLogout = async () => {
    setIsLogoutLoading(true);
    await logout();
  };

  return (
    <aside className={`flex min-h-screen w-64 flex-col border-r border-border bg-background ${className || ''}`}>
      <div className="border-b border-border p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Globe className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h1 className="font-serif text-2xl font-bold text-primary">CVOPTIMIZER</h1>
            <p className="mt-1 text-xs text-muted-foreground">Admin Panel</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {menuItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] transition-colors ${
                isActive
                  ? 'bg-primary font-medium text-primary-foreground'
                  : 'text-foreground hover:bg-secondary'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="rounded-xl border border-border bg-muted/30 p-3">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Theme</span>
            <button
              type="button"
              onClick={() => onThemeModeChange?.(themeMode === 'dark' ? 'light' : 'dark')}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:bg-secondary"
              aria-label={themeMode === 'dark' ? 'Switch admin to light mode' : 'Switch admin to dark mode'}
            >
              {themeMode === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {themeMode === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {accentOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => onAccentChange?.(option.value)}
                className={`flex h-9 items-center justify-center rounded-lg border transition ${
                  accent === option.value ? 'border-primary bg-card ring-2 ring-primary/30' : 'border-border bg-card hover:bg-secondary'
                }`}
                aria-label={`Use ${option.label} admin accent`}
                title={option.label}
              >
                <span className={`h-4 w-4 rounded-full ${option.className}`} />
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={handleLogout}
          disabled={isLogoutLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-destructive px-4 py-3 text-sm font-medium text-destructive-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
        >
          <LogOut className="h-4 w-4" />
          {isLogoutLoading ? 'Logging out...' : 'Logout'}
        </button>
      </div>
    </aside>
  );
}
