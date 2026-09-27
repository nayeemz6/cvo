'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, getDocs } from 'firebase/firestore';
import { AlertTriangle, Crown, Download, Eye, Monitor, Search, Shield, Smartphone, Trash2, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { isProtectedAdminAccount } from '@/lib/admin-access';
import { apiRequest } from '@/lib/api-client';
import { unwrapEnvelopeData } from '@/lib/api-utils';
import { db } from '@/lib/firebase';
import { type NotificationPreferences, queueNotification } from '@/lib/notifications';
import { hasPremiumAccess } from '@/lib/premium';
import { buildUsersCsv } from '@/lib/user-csv';

interface UserRecord {
  id: string;
  uid: string;
  email: string;
  notificationPreferences?: NotificationPreferences;
  deviceType?: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  phone?: string;
  location?: string;
  jobTitle?: string;
  bio?: string;
  avatarUrl?: string;
  wishlistedJobs?: string[];
  hasBuiltCv?: boolean;
  firstCvCreatedAt?: any;
  active?: boolean;
  isPremium?: boolean;
  premiumSince?: any;
  premiumExpiry?: any;
  premiumInterval?: 'weekly' | 'monthly' | 'yearly' | null;
  createdAt?: any;
  lastLoginAt?: any;
  toolUsage?: {
    cvOptimizer?: ToolUsageRecord;
    atsChecker?: ToolUsageRecord;
    coverLetter?: ToolUsageRecord;
  };
}

interface ToolUsageRecord {
  date?: string;
  count?: number;
  totalUses?: number;
  lastUsedAt?: any;
}

interface JobPreview {
  id: string;
  title?: string;
  company?: string;
  slug?: string;
}

const ITEMS_PER_PAGE = 20;

function getTimestampDate(value: any) {
  if (!value) return null;

  if (typeof value?.toDate === 'function') {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'object' && value !== null && typeof value._seconds === 'number') {
    const date = new Date(value._seconds * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value: any) {
  const date = getTimestampDate(value);
  return date
    ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'N/A';
}

function renderDeviceType(deviceType?: string) {
  const normalized = (deviceType || '').trim().toLowerCase();

  if (normalized === 'mobile' || normalized === 'app' || normalized === 'ios' || normalized === 'android') {
    return (
      <span className="inline-flex items-center gap-2">
        <Smartphone className="h-4 w-4 text-primary" />
        <span>Mobile</span>
      </span>
    );
  }

  if (normalized === 'web') {
    return (
      <span className="inline-flex items-center gap-2">
        <Monitor className="h-4 w-4 text-primary" />
        <span>Web</span>
      </span>
    );
  }

  return 'N/A';
}

function normalizeDeviceType(deviceType?: string) {
  const normalized = (deviceType || '').trim().toLowerCase();

  if (normalized === 'mobile' || normalized === 'app' || normalized === 'ios' || normalized === 'android') {
    return 'mobile';
  }

  if (normalized === 'web') {
    return 'web';
  }

  return 'unknown';
}

function isProtectedUser(userRecord: UserRecord) {
  return isProtectedAdminAccount(userRecord.email)
}

function getToolUseCount(userRecord: UserRecord, tool: 'cvOptimizer' | 'coverLetter') {
  const usage = userRecord.toolUsage?.[tool];
  const lifetimeTotal = Number(usage?.totalUses);

  if (Number.isFinite(lifetimeTotal) && lifetimeTotal > 0) {
    return lifetimeTotal;
  }

  const legacyDailyCount = Number(usage?.count);
  return Number.isFinite(legacyDailyCount) && legacyDailyCount > 0 ? legacyDailyCount : 0;
}

function hasUsedTool(userRecord: UserRecord, tool: 'cvOptimizer' | 'coverLetter') {
  return getToolUseCount(userRecord, tool) > 0;
}

function formatToolUseCount(count: number) {
  return `${count} ${count === 1 ? 'use' : 'uses'}`;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [jobsMap, setJobsMap] = useState<Record<string, JobPreview>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'premium'>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | 'web' | 'mobile' | 'unknown'>('all');
  const [cvFilter, setCvFilter] = useState<'all' | 'created' | 'not-recorded'>('all');
  const [toolFilter, setToolFilter] = useState<'all' | 'cvOptimizer' | 'coverLetter' | 'both' | 'none'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState<UserRecord | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [userPendingDelete, setUserPendingDelete] = useState<UserRecord | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [usersResponse, jobsSnapshot] = await Promise.all([
          apiRequest<{ data?: UserRecord[] }>('/api/admin/users', {
            method: 'GET',
          }),
          getDocs(collection(db, 'jobs')),
        ]);

        const userRows = unwrapEnvelopeData<UserRecord[]>(usersResponse) || [];

        userRows.sort((a, b) => {
          const aTime = getTimestampDate(a.createdAt)?.getTime() || 0;
          const bTime = getTimestampDate(b.createdAt)?.getTime() || 0;
          return bTime - aTime;
        });

        const mappedJobs = jobsSnapshot.docs.reduce<Record<string, JobPreview>>((acc, jobDoc) => {
          acc[jobDoc.id] = { ...(jobDoc.data() as Omit<JobPreview, 'id'>), id: jobDoc.id };
          return acc;
        }, {});

        setUsers(userRows);
        setJobsMap(mappedJobs);
      } catch (error) {
        console.error('Error fetching users:', error);
        toast.error('Unable to load users right now.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      const searchableName = `${user.firstName || ''} ${user.lastName || ''} ${user.displayName || ''}`.toLowerCase();
      const matchesSearch =
        !searchTerm ||
        searchableName.includes(searchTerm.toLowerCase()) ||
        user.email?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && user.active !== false) ||
        (statusFilter === 'inactive' && user.active === false) ||
        (statusFilter === 'premium' && hasPremiumAccess(user));

      const normalizedDeviceType = normalizeDeviceType(user.deviceType);
      const matchesPlatform = platformFilter === 'all' || normalizedDeviceType === platformFilter;
      const matchesCvStatus =
        cvFilter === 'all' ||
        (cvFilter === 'created' && user.hasBuiltCv === true) ||
        (cvFilter === 'not-recorded' && user.hasBuiltCv !== true);
      const usedCvOptimizer = hasUsedTool(user, 'cvOptimizer');
      const usedCoverLetter = hasUsedTool(user, 'coverLetter');
      const matchesToolUsage =
        toolFilter === 'all' ||
        (toolFilter === 'cvOptimizer' && usedCvOptimizer) ||
        (toolFilter === 'coverLetter' && usedCoverLetter) ||
        (toolFilter === 'both' && usedCvOptimizer && usedCoverLetter) ||
        (toolFilter === 'none' && !usedCvOptimizer && !usedCoverLetter);

      return matchesSearch && matchesStatus && matchesPlatform && matchesCvStatus && matchesToolUsage;
    });
  }, [cvFilter, platformFilter, searchTerm, statusFilter, toolFilter, users]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / ITEMS_PER_PAGE));
  const paginatedUsers = filteredUsers.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const downloadCsv = () => {
    if (loading || filteredUsers.length === 0) return;
    try {
      const url = URL.createObjectURL(new Blob([buildUsersCsv(filteredUsers)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      try {
        link.href = url;
        link.download = `cvoptimizer-users-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        toast.success(`CSV download started for ${filteredUsers.length} users.`);
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      console.error('Unable to export users:', error);
      toast.error('Unable to download the CSV. Please try again.');
    }
  };

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);

  const stats = useMemo(() => {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    return {
      totalUsers: users.length,
      activeUsers: users.filter((user) => user.active !== false).length,
      premiumUsers: users.filter((user) => hasPremiumAccess(user)).length,
      webUsers: users.filter((user) => normalizeDeviceType(user.deviceType) === 'web').length,
      mobileUsers: users.filter((user) => normalizeDeviceType(user.deviceType) === 'mobile').length,
      newThisMonth: users.filter((user) => {
        const createdAt = getTimestampDate(user.createdAt);
        return createdAt ? createdAt >= monthStart : false;
      }).length,
    };
  }, [users]);

  const selectedUserHasActivePremium = useMemo(() => hasPremiumAccess(selectedUser), [selectedUser]);

  const toggleStatus = async (userRecord: UserRecord) => {
    if (isProtectedUser(userRecord)) {
      toast.error('The owner account cannot be suspended from the admin panel.');
      return;
    }

    setActionLoadingId(userRecord.id);
    try {
      const nextActive = userRecord.active === false;
      const response = await apiRequest<{ data?: { active?: boolean } }>(`/api/admin/users/${encodeURIComponent(userRecord.id)}`, {
        method: 'PATCH',
        body: {
          active: nextActive,
        },
      });
      const payload = unwrapEnvelopeData<{ active?: boolean }>(response)
      const resolvedActive = typeof payload?.active === 'boolean' ? payload.active : nextActive

      if (!resolvedActive) {
        await queueNotification({
          userId: userRecord.uid || userRecord.id,
          email: userRecord.email,
          type: 'account_suspended',
          title: 'Your account has been suspended',
          message: 'An administrator has suspended access to your account. Please contact support if you need help.',
          preferences: userRecord.notificationPreferences,
        });
      }

      setUsers((current) =>
        current.map((entry) => (entry.id === userRecord.id ? { ...entry, active: resolvedActive } : entry))
      );

      if (selectedUser?.id === userRecord.id) {
        setSelectedUser({ ...userRecord, active: resolvedActive });
      }

      toast.success(resolvedActive ? 'User activated.' : 'User suspended.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update user status.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const setPremiumAccess = async (userRecord: UserRecord, nextPremium: boolean) => {
    setActionLoadingId(userRecord.id);
    try {
      const hadActivePremium = hasPremiumAccess(userRecord);
      const requestedInterval = nextPremium ? userRecord.premiumInterval || 'monthly' : null
      const response = await apiRequest<{
        data?: {
          isPremium?: boolean
          premiumSince?: UserRecord['premiumSince']
          premiumExpiry?: UserRecord['premiumExpiry']
          premiumInterval?: UserRecord['premiumInterval']
        }
      }>(`/api/admin/users/${encodeURIComponent(userRecord.id)}`, {
        method: 'PATCH',
        body: {
          isPremium: nextPremium,
          premiumInterval: requestedInterval,
        },
      });
      const payload = unwrapEnvelopeData<{
        isPremium?: boolean
        premiumSince?: UserRecord['premiumSince']
        premiumExpiry?: UserRecord['premiumExpiry']
        premiumInterval?: UserRecord['premiumInterval']
      }>(response)
      const resolvedPremium = typeof payload?.isPremium === 'boolean' ? payload.isPremium : nextPremium

      await queueNotification({
        userId: userRecord.uid || userRecord.id,
        email: userRecord.email,
        type: !resolvedPremium ? 'premium_terminated' : hadActivePremium ? 'premium_extended' : 'premium_started',
        title: !resolvedPremium
          ? 'Premium terminated'
          : hadActivePremium
            ? 'Premium extended'
            : 'Premium activated',
        message: !resolvedPremium
          ? 'An administrator has terminated your premium access immediately.'
          : hadActivePremium
            ? 'An administrator has extended your premium access.'
            : 'An administrator has activated premium on your account.',
        preferences: userRecord.notificationPreferences,
        metadata: {
          interval: resolvedPremium ? payload?.premiumInterval || requestedInterval : null,
        },
      });

      const nextUser = {
        ...userRecord,
        isPremium: resolvedPremium,
        premiumSince: resolvedPremium ? payload?.premiumSince ?? userRecord.premiumSince : null,
        premiumExpiry: resolvedPremium ? payload?.premiumExpiry ?? userRecord.premiumExpiry : null,
        premiumInterval: resolvedPremium ? payload?.premiumInterval ?? requestedInterval : null,
      };

      setUsers((current) =>
        current.map((entry) => (entry.id === userRecord.id ? nextUser : entry))
      );

      if (selectedUser?.id === userRecord.id) {
        setSelectedUser(nextUser);
      }

      toast.success(resolvedPremium ? 'Premium access granted.' : 'Premium access terminated immediately.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update premium access.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const removeUser = async (userRecord: UserRecord) => {
    if (isProtectedUser(userRecord)) {
      toast.error(`${userRecord.email} is the owner account and cannot be deleted from the admin panel.`);
      return;
    }

    setActionLoadingId(userRecord.id);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(userRecord.id)}`, {
        method: 'DELETE',
      });

      await queueNotification({
        userId: userRecord.uid || userRecord.id,
        email: userRecord.email,
        type: 'account_deleted',
        title: 'Your account has been deleted',
        message: 'An administrator has removed your account from CVOPTIMIZER.',
        preferences: userRecord.notificationPreferences,
      });

      setUsers((current) => current.filter((entry) => entry.id !== userRecord.id));
      if (selectedUser?.id === userRecord.id) {
        setSelectedUser(null);
      }
      toast.success('User deleted successfully.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to delete this user.');
    } finally {
      setUserPendingDelete(null);
      setActionLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
        <h1 className="font-serif text-2xl font-bold text-foreground sm:text-4xl">Users</h1>
        <p className="text-muted-foreground">Review frontend users, monitor activity, and manage account status.</p>
        </div>
        <Button variant="outline" className="w-full shrink-0 sm:w-auto" onClick={downloadCsv}
          disabled={loading || filteredUsers.length === 0} title="Download all users matching the current filters">
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          Download CSV
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Total Users</p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">{stats.totalUsers}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Active</p>
          <p className="mt-2 text-2xl font-bold text-primary sm:text-3xl">{stats.activeUsers}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">New This Month</p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">{stats.newThisMonth}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Web Users</p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">{stats.webUsers}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Mobile Users</p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">{stats.mobileUsers}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Premium</p>
          <p className="mt-2 text-2xl font-bold text-amber-700 sm:text-3xl">{stats.premiumUsers}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative w-full max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                setCurrentPage(1);
              }}
              className="pl-9"
              placeholder="Search by name or email"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Button
              variant={statusFilter === 'all' ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setStatusFilter('all');
                setCurrentPage(1);
              }}
            >
              All
            </Button>
            <Button
              variant={statusFilter === 'active' ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setStatusFilter('active');
                setCurrentPage(1);
              }}
            >
              Active
            </Button>
            <Button
              variant={statusFilter === 'inactive' ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setStatusFilter('inactive');
                setCurrentPage(1);
              }}
            >
              Inactive
            </Button>
            <Button
              variant={statusFilter === 'premium' ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setStatusFilter('premium');
                setCurrentPage(1);
              }}
            >
              Premium
            </Button>
          </div>
        </div>

        <div className="mb-5 grid gap-3 rounded-xl border border-border bg-muted/30 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div>
            <p className="text-sm font-medium text-foreground">Platform</p>
            <p className="text-xs text-muted-foreground">Filter users by the app they signed in from.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-end">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
              {[
                { value: 'all', label: 'All Platforms' },
                { value: 'web', label: 'Web' },
                { value: 'mobile', label: 'Mobile' },
                { value: 'unknown', label: 'Unknown' },
              ].map((item) => (
                <Button
                  key={item.value}
                  variant={platformFilter === item.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setPlatformFilter(item.value as typeof platformFilter);
                    setCurrentPage(1);
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="min-w-48">
              <label htmlFor="cv-status-filter" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Build CV status
              </label>
              <Select
                value={cvFilter}
                onValueChange={(value: typeof cvFilter) => {
                  setCvFilter(value);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger id="cv-status-filter" className="w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All CV statuses</SelectItem>
                  <SelectItem value="created">Created CV</SelectItem>
                  <SelectItem value="not-recorded">Not recorded</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-52">
              <label htmlFor="tool-usage-filter" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Tool activity
              </label>
              <Select
                value={toolFilter}
                onValueChange={(value: typeof toolFilter) => {
                  setToolFilter(value);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger id="tool-usage-filter" className="w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tool activity</SelectItem>
                  <SelectItem value="cvOptimizer">Used CV Optimizer</SelectItem>
                  <SelectItem value="coverLetter">Used Cover Letter</SelectItem>
                  <SelectItem value="both">Used both tools</SelectItem>
                  <SelectItem value="none">Used neither tool</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : (
          <>
            {paginatedUsers.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                No users matched your filters.
              </div>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {paginatedUsers.map((userRecord) => {
                    const hasActivePremium = hasPremiumAccess(userRecord);
                    const protectedUser = isProtectedUser(userRecord);
                    const displayName =
                      userRecord.displayName || `${userRecord.firstName || ''} ${userRecord.lastName || ''}`.trim() || 'User';
                    const initials = displayName
                      .split(' ')
                      .map((part) => part.charAt(0))
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <div key={userRecord.id} className="rounded-2xl border border-border p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar className="h-11 w-11">
                              <AvatarImage src={userRecord.avatarUrl || undefined} alt={displayName} />
                              <AvatarFallback>{initials || 'U'}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="truncate font-medium text-foreground">{displayName}</p>
                                {hasActivePremium ? <Crown className="h-4 w-4 shrink-0 text-amber-600" /> : null}
                              </div>
                              <p className="truncate text-sm text-muted-foreground">{userRecord.email}</p>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <Badge variant={userRecord.active === false ? 'destructive' : 'outline'}>
                              {userRecord.active === false ? 'Inactive' : 'Active'}
                            </Badge>
                            {hasActivePremium ? <Badge className="bg-amber-100 text-amber-800">Pro</Badge> : null}
                          </div>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Joined</p>
                            <p className="mt-1 font-medium">{formatDate(userRecord.createdAt)}</p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Last Login</p>
                            <p className="mt-1 font-medium">{formatDate(userRecord.lastLoginAt)}</p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Saved Jobs</p>
                            <p className="mt-1 font-medium">{userRecord.wishlistedJobs?.length || 0}</p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Built CV</p>
                            <p className="mt-1 font-medium">{userRecord.hasBuiltCv ? 'Yes' : 'Not recorded'}</p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">CV Optimizer</p>
                            <p className="mt-1 font-medium">
                              {hasUsedTool(userRecord, 'cvOptimizer')
                                ? formatToolUseCount(getToolUseCount(userRecord, 'cvOptimizer'))
                                : 'Not used'}
                            </p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Cover Letter</p>
                            <p className="mt-1 font-medium">
                              {hasUsedTool(userRecord, 'coverLetter')
                                ? formatToolUseCount(getToolUseCount(userRecord, 'coverLetter'))
                                : 'Not used'}
                            </p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Location</p>
                            <p className="mt-1 font-medium">{userRecord.location || 'N/A'}</p>
                          </div>
                          <div className="rounded-xl bg-muted/40 p-3">
                            <p className="text-xs text-muted-foreground">Device</p>
                            <div className="mt-1 font-medium">{renderDeviceType(userRecord.deviceType)}</div>
                          </div>
                        </div>

                        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <Button variant="outline" size="sm" onClick={() => setSelectedUser(userRecord)}>
                            <Eye className="h-4 w-4" />
                            View
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleStatus(userRecord)}
                            disabled={actionLoadingId === userRecord.id || protectedUser}
                          >
                            {userRecord.active === false ? <UserCheck className="h-4 w-4" /> : <UserX className="h-4 w-4" />}
                            {userRecord.active === false ? 'Activate' : 'Suspend'}
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => setUserPendingDelete(userRecord)}
                            disabled={actionLoadingId === userRecord.id || protectedUser}
                          >
                            <Trash2 className="h-4 w-4" />
                            {protectedUser ? 'Owner Protected' : 'Delete'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Avatar</TableHead>
                        <TableHead>First Name</TableHead>
                        <TableHead>Last Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Joined</TableHead>
                        <TableHead>Last Login</TableHead>
                        <TableHead>Device</TableHead>
                        <TableHead>Saved Jobs</TableHead>
                        <TableHead>Built CV</TableHead>
                        <TableHead>CV Optimizer</TableHead>
                        <TableHead>Cover Letter</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedUsers.map((userRecord) => {
                        const hasActivePremium = hasPremiumAccess(userRecord);
                        const protectedUser = isProtectedUser(userRecord);
                        const displayName =
                          userRecord.displayName || `${userRecord.firstName || ''} ${userRecord.lastName || ''}`.trim() || 'User';
                        const initials = displayName
                          .split(' ')
                          .map((part) => part.charAt(0))
                          .join('')
                          .slice(0, 2)
                          .toUpperCase();

                        return (
                          <TableRow key={userRecord.id}>
                            <TableCell>
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={userRecord.avatarUrl || undefined} alt={displayName} />
                                <AvatarFallback>{initials || 'U'}</AvatarFallback>
                              </Avatar>
                            </TableCell>
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2">
                                <span>{userRecord.firstName || 'N/A'}</span>
                                {hasActivePremium ? <Crown className="h-4 w-4 text-amber-600" /> : null}
                              </div>
                            </TableCell>
                            <TableCell className="font-medium">{userRecord.lastName || 'N/A'}</TableCell>
                            <TableCell>{userRecord.email}</TableCell>
                            <TableCell>{formatDate(userRecord.createdAt)}</TableCell>
                            <TableCell>{formatDate(userRecord.lastLoginAt)}</TableCell>
                            <TableCell>{renderDeviceType(userRecord.deviceType)}</TableCell>
                            <TableCell>{userRecord.wishlistedJobs?.length || 0}</TableCell>
                            <TableCell>
                              <Badge variant={userRecord.hasBuiltCv ? 'outline' : 'secondary'}>
                                {userRecord.hasBuiltCv ? 'Yes' : 'Not recorded'}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant={hasUsedTool(userRecord, 'cvOptimizer') ? 'outline' : 'secondary'}>
                                {hasUsedTool(userRecord, 'cvOptimizer')
                                  ? formatToolUseCount(getToolUseCount(userRecord, 'cvOptimizer'))
                                  : 'Not used'}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant={hasUsedTool(userRecord, 'coverLetter') ? 'outline' : 'secondary'}>
                                {hasUsedTool(userRecord, 'coverLetter')
                                  ? formatToolUseCount(getToolUseCount(userRecord, 'coverLetter'))
                                  : 'Not used'}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-2">
                                <Badge variant={userRecord.active === false ? 'destructive' : 'outline'}>
                                  {userRecord.active === false ? 'Inactive' : 'Active'}
                                </Badge>
                                {hasActivePremium ? <Badge className="bg-amber-100 text-amber-800">Pro</Badge> : null}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-2">
                                <Button variant="outline" size="sm" onClick={() => setSelectedUser(userRecord)}>
                                  <Eye className="h-4 w-4" />
                                  View
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => toggleStatus(userRecord)}
                                  disabled={actionLoadingId === userRecord.id || protectedUser}
                                >
                                  {userRecord.active === false ? <UserCheck className="h-4 w-4" /> : <UserX className="h-4 w-4" />}
                                  {userRecord.active === false ? 'Activate' : 'Suspend'}
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => setUserPendingDelete(userRecord)}
                                  disabled={actionLoadingId === userRecord.id || protectedUser}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  {protectedUser ? 'Owner Protected' : 'Delete'}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}

            {totalPages > 1 ? (
              <div className="mt-6">
                <Pagination>
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#"
                        onClick={(event) => {
                          event.preventDefault();
                          setCurrentPage((page) => Math.max(1, page - 1));
                        }}
                      />
                    </PaginationItem>
                    {Array.from({ length: totalPages }).map((_, index) => {
                      const page = index + 1;
                      return (
                        <PaginationItem key={page}>
                          <PaginationLink
                            href="#"
                            isActive={page === currentPage}
                            onClick={(event) => {
                              event.preventDefault();
                              setCurrentPage(page);
                            }}
                          >
                            {page}
                          </PaginationLink>
                        </PaginationItem>
                      );
                    })}
                    <PaginationItem>
                      <PaginationNext
                        href="#"
                        onClick={(event) => {
                          event.preventDefault();
                          setCurrentPage((page) => Math.min(totalPages, page + 1));
                        }}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            ) : null}
          </>
        )}
      </div>

      <Drawer open={Boolean(selectedUser)} onOpenChange={(open) => (!open ? setSelectedUser(null) : null)} direction="right">
        <DrawerContent className="h-full max-w-xl">
          {selectedUser ? (
            <>
              <DrawerHeader>
                <DrawerTitle>
                  {selectedUser.displayName || `${selectedUser.firstName || ''} ${selectedUser.lastName || ''}`.trim() || 'User'}
                </DrawerTitle>
                <DrawerDescription>{selectedUser.email}</DrawerDescription>
              </DrawerHeader>
              <div className="space-y-6 overflow-y-auto p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">First Name</p>
                    <p className="mt-1 font-medium">{selectedUser.firstName || 'N/A'}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Last Name</p>
                    <p className="mt-1 font-medium">{selectedUser.lastName || 'N/A'}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Phone</p>
                    <p className="mt-1 font-medium">{selectedUser.phone || 'N/A'}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Location</p>
                    <p className="mt-1 font-medium">{selectedUser.location || 'N/A'}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Job Title</p>
                    <p className="mt-1 font-medium">{selectedUser.jobTitle || 'N/A'}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Device Type</p>
                    <div className="mt-1 font-medium">{renderDeviceType(selectedUser.deviceType)}</div>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Joined</p>
                    <p className="mt-1 font-medium">{formatDate(selectedUser.createdAt)}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Premium Since</p>
                    <p className="mt-1 font-medium">{formatDate(selectedUser.premiumSince)}</p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-xs text-muted-foreground">Premium Expiry</p>
                    <p className="mt-1 font-medium">{formatDate(selectedUser.premiumExpiry)}</p>
                  </div>
                </div>

                <div className="rounded-xl border p-4">
                  <p className="text-xs text-muted-foreground">Bio</p>
                  <p className="mt-1 whitespace-pre-wrap font-medium">{selectedUser.bio || 'No bio added yet.'}</p>
                </div>

                <div className="rounded-xl border p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold">Premium Access</h3>
                    {selectedUserHasActivePremium ? <Badge className="bg-amber-100 text-amber-800">Pro</Badge> : <Badge variant="outline">Free</Badge>}
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    {selectedUserHasActivePremium ? (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => setPremiumAccess(selectedUser, true)}
                          disabled={actionLoadingId === selectedUser.id}
                        >
                          Extend Premium
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => setPremiumAccess(selectedUser, false)}
                          disabled={actionLoadingId === selectedUser.id}
                        >
                          Terminate Pro
                        </Button>
                      </>
                    ) : (
                      <Button
                        onClick={() => setPremiumAccess(selectedUser, true)}
                        disabled={actionLoadingId === selectedUser.id}
                      >
                        Grant Premium Access
                      </Button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">Build CV</h3>
                      <p className="text-sm text-muted-foreground">
                        {selectedUser.hasBuiltCv
                          ? `First CV recorded ${formatDate(selectedUser.firstCvCreatedAt)}`
                          : 'No CV creation has been recorded for this user yet.'}
                      </p>
                    </div>
                    <Badge variant={selectedUser.hasBuiltCv ? 'outline' : 'secondary'}>
                      {selectedUser.hasBuiltCv ? 'Created' : 'Not recorded'}
                    </Badge>
                  </div>
                </div>

                <div className="rounded-xl border p-4">
                  <h3 className="font-semibold">Tool Activity</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Recorded activity from signed-in users. New activity includes a lifetime total and last-used date.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {([
                      { key: 'cvOptimizer' as const, label: 'CV Optimizer' },
                      { key: 'coverLetter' as const, label: 'Cover Letter' },
                    ]).map((tool) => {
                      const count = getToolUseCount(selectedUser, tool.key);
                      const lastUsedAt = selectedUser.toolUsage?.[tool.key]?.lastUsedAt;

                      return (
                        <div key={tool.key} className="rounded-lg bg-muted/40 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-medium">{tool.label}</p>
                            <Badge variant={count > 0 ? 'outline' : 'secondary'}>
                              {count > 0 ? formatToolUseCount(count) : 'Not used'}
                            </Badge>
                          </div>
                          <p className="mt-2 text-xs text-muted-foreground">
                            Last used: {lastUsedAt ? formatDate(lastUsedAt) : count > 0 ? 'Before detailed tracking' : 'Never'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold">Saved Jobs</h3>
                    <Badge variant="outline">{selectedUser.wishlistedJobs?.length || 0}</Badge>
                  </div>
                  {selectedUser.wishlistedJobs && selectedUser.wishlistedJobs.length > 0 ? (
                    <div className="space-y-3">
                      {selectedUser.wishlistedJobs.map((jobId) => {
                        const job = jobsMap[jobId];
                        return (
                          <div key={jobId} className="rounded-lg border p-3">
                            {job ? (
                              <>
                                <p className="font-medium">{job.title || 'Untitled Job'}</p>
                                <p className="text-sm text-muted-foreground">{job.company || 'Unknown Company'}</p>
                                {job.slug ? (
                                  <Link href={`/jobs/${job.slug}`} className="mt-2 inline-block text-sm text-primary hover:underline">
                                    View job
                                  </Link>
                                ) : null}
                              </>
                            ) : (
                              <p className="text-sm text-muted-foreground">This saved job no longer exists.</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">This user has not saved any jobs yet.</p>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </DrawerContent>
      </Drawer>

      <AlertDialog
        open={Boolean(userPendingDelete)}
        onOpenChange={(open) => {
          if (!open && actionLoadingId !== userPendingDelete?.id) {
            setUserPendingDelete(null);
          }
        }}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              {isProtectedUser(userPendingDelete || { id: '', uid: '', email: '' }) ? (
                <Shield className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <AlertDialogTitle>
              {isProtectedUser(userPendingDelete || { id: '', uid: '', email: '' })
                ? 'This account is protected'
                : 'Delete this user?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3 text-left">
              {userPendingDelete ? (
                <>
                  <span className="block rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
                    {userPendingDelete.email}
                  </span>
                  {isProtectedUser(userPendingDelete) ? (
                    <span className="block">
                      The owner account is protected and cannot be deleted from the admin panel.
                    </span>
                  ) : (
                    <span className="block">
                      This removes the user record from Firestore and sends an account deletion notification. This does
                      not remove the Firebase Authentication account.
                    </span>
                  )}
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionLoadingId === userPendingDelete?.id}>
              {isProtectedUser(userPendingDelete || { id: '', uid: '', email: '' }) ? 'Close' : 'Keep user'}
            </AlertDialogCancel>
            {!isProtectedUser(userPendingDelete || { id: '', uid: '', email: '' }) ? (
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                disabled={actionLoadingId === userPendingDelete?.id}
                onClick={(event) => {
                  event.preventDefault();
                  if (userPendingDelete) {
                    void removeUser(userPendingDelete);
                  }
                }}
              >
                {actionLoadingId === userPendingDelete?.id ? 'Deleting...' : 'Delete user'}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
