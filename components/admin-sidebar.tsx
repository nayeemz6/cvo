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
  SlidersHorizontal,
  Settings2,
  Server,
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
}

export function AdminSidebar({ className, onNavigate }: AdminSidebarProps) {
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
