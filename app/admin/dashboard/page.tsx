'use client'

import { SubscriptionEarnings } from '@/components/admin/subscription-earnings'

import { useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { collection, getDocs } from 'firebase/firestore'
import {
  Briefcase,
  FileText,
  Megaphone,
  Sparkles,
  Users,
  Eye,
  TimerReset,
  ShoppingBag,
  Wrench,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from 'recharts'
import Link from 'next/link'

import { auth, db } from '@/lib/firebase'
import { isProtectedAdminAccount } from '@/lib/admin-access'
import { Card } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'

type DashboardStats = {
  users: number
  jobs: number
  blogs: number
  ads: number
  recentUsers: number
  recentJobs: number
  recentBlogs: number
  recentAds: number
}

type VisitorAnalytics = {
  configured: boolean
  error?: string
  summary: {
    activeUsers: number
    pageViews: number
    sessions: number
  } | null
  dailyVisitors: Array<{
    date: string
    activeUsers: number
    pageViews: number
  }>
  topPages: Array<{
    page: string
    pageViews: number
  }>
  trafficSources: Array<{
    source: string
    sessions: number
  }>
  trafficSourcesDaily: Array<{
    date: string
    direct: number
    bing: number
    facebook: number
    google: number
    x: number
    instagram: number
    linkedin: number
    other: number
  }>
}

type AnalyticsRange = '1d' | '7d' | '30d'

type FirestoreTimestampLike = {
  toDate?: () => Date
  seconds?: number
}

const initialStats: DashboardStats = {
  users: 0,
  jobs: 0,
  blogs: 0,
  ads: 0,
  recentUsers: 0,
  recentJobs: 0,
  recentBlogs: 0,
  recentAds: 0,
}

const chartConfig = {
  items: { label: 'Items', color: '#0f7a3a' },
  activeUsers: { label: 'Visitors', color: '#0f7a3a' },
  pageViews: { label: 'Pageviews', color: '#d62828' },
  sessions: { label: 'Sessions', color: '#0f7a3a' },
  direct: { label: 'Direct', color: '#64748B' },
  bing: { label: 'Bing Search', color: '#008373' },
  facebook: { label: 'Facebook', color: '#1877F2' },
  google: { label: 'Google', color: '#F4B400' },
  x: { label: 'X', color: '#111111' },
  instagram: { label: 'Instagram', color: '#E1306C' },
  linkedin: { label: 'LinkedIn', color: '#0A66C2' },
  other: { label: 'Other', color: '#6b7280' },
} as const

const sourceColorMap: Record<string, string> = {
  Direct: '#64748B',
  'Bing Search': '#008373',
  Facebook: '#1877F2',
  Google: '#F4B400',
  X: '#111111',
  Instagram: '#E1306C',
  LinkedIn: '#0A66C2',
  Other: '#6b7280',
}

const analyticsRangeOptions: Array<{ value: AnalyticsRange; label: string; description: string }> = [
  { value: '1d', label: '1 day', description: 'today' },
  { value: '7d', label: '7 days', description: 'the last 7 days' },
  { value: '30d', label: '1 month', description: 'the last month' },
]

function getDate(value: unknown): Date | null {
  if (!value) return null

  if (value instanceof Date) return value

  if (typeof value === 'object' && value !== null) {
    const timestamp = value as FirestoreTimestampLike

    if (typeof timestamp.toDate === 'function') {
      return timestamp.toDate()
    }

    if (typeof timestamp.seconds === 'number') {
      return new Date(timestamp.seconds * 1000)
    }
  }

  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }

  return null
}

function countRecent(items: Array<Record<string, unknown>>, days = 30) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000

  return items.filter((item) => {
    const createdAt = getDate(item.createdAt)
    return createdAt ? createdAt.getTime() >= cutoff : false
  }).length
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<DashboardStats>(initialStats)
  const [loading, setLoading] = useState(true)
  const [visitorAnalytics, setVisitorAnalytics] = useState<VisitorAnalytics>({
    configured: false,
    summary: null,
    dailyVisitors: [],
    topPages: [],
    trafficSources: [],
    trafficSourcesDaily: [],
  })
  const [analyticsLoading, setAnalyticsLoading] = useState(true)
  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>('7d')

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const [usersSnap, jobsSnap, blogsSnap, adsSnap] = await Promise.all([
          getDocs(collection(db, 'users')),
          getDocs(collection(db, 'jobs')),
          getDocs(collection(db, 'blogs')),
          getDocs(collection(db, 'ads_config')),
        ])

        const users = usersSnap.docs
          .map((doc) => doc.data() as Record<string, unknown>)
          .filter((user) => !isProtectedAdminAccount(typeof user.email === 'string' ? user.email : null))
        const jobs = jobsSnap.docs.map((doc) => doc.data() as Record<string, unknown>)
        const blogs = blogsSnap.docs.map((doc) => doc.data() as Record<string, unknown>)
        const ads = adsSnap.docs.map((doc) => doc.data() as Record<string, unknown>)

        setStats({
          users: users.length,
          jobs: jobs.length,
          blogs: blogs.length,
          ads: ads.length,
          recentUsers: countRecent(users),
          recentJobs: countRecent(jobs),
          recentBlogs: countRecent(blogs),
          recentAds: countRecent(ads),
        })
      } catch (error) {
        console.error('Error fetching stats:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [])

  useEffect(() => {
    const fetchVisitorAnalytics = async (token: string) => {
      try {
        const response = await fetch(`/api/admin/analytics?range=${analyticsRange}`, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        if (!response.ok) {
          const errorBody = (await response.json().catch(() => null)) as { message?: string } | null
          throw new Error(errorBody?.message || `Request failed with status ${response.status}.`)
        }

        const data = (await response.json()) as VisitorAnalytics
        setVisitorAnalytics(data)
      } catch (error) {
        console.error('Error fetching visitor analytics:', error)
      } finally {
        setAnalyticsLoading(false)
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setVisitorAnalytics({
          configured: false,
          error: 'Admin authentication is required to load visitor analytics.',
          summary: null,
          dailyVisitors: [],
          topPages: [],
          trafficSources: [],
          trafficSourcesDaily: [],
        })
        setAnalyticsLoading(false)
        return
      }

      setAnalyticsLoading(true)
      const token = await user.getIdToken()
      await fetchVisitorAnalytics(token)
    })

    return unsubscribe
  }, [analyticsRange])

  const totalContent = stats.users + stats.jobs + stats.blogs + stats.ads

  const activityData = useMemo(
    () => [
      { name: 'Jobs', items: stats.recentJobs },
      { name: 'Blogs', items: stats.recentBlogs },
      { name: 'Ads', items: stats.recentAds },
    ],
    [stats.recentAds, stats.recentBlogs, stats.recentJobs]
  )

  const topPagesData = useMemo(
    () =>
      visitorAnalytics.topPages.map((item) => ({
        ...item,
        shortPage: item.page.length > 18 ? `${item.page.slice(0, 18)}...` : item.page,
      })),
    [visitorAnalytics.topPages]
  )

  const trafficSourcesData = useMemo(
    () =>
      visitorAnalytics.trafficSources.map((item) => ({
        ...item,
        color: sourceColorMap[item.source] || '#0f7a3a',
      })),
    [visitorAnalytics.trafficSources]
  )

  const selectedAnalyticsRange = analyticsRangeOptions.find((option) => option.value === analyticsRange) || analyticsRangeOptions[1]

  const statCards = [
    {
      label: 'Users',
      value: stats.users,
      href: '/admin/users',
      icon: Users,
      note: `${stats.recentUsers} joined in the last 30 days`,
      accent: 'from-sky-500/20 via-sky-500/5 to-transparent',
      iconClass: 'bg-sky-500/15 text-sky-700',
    },
    {
      label: 'Jobs',
      value: stats.jobs,
      href: '/admin/jobs',
      icon: Briefcase,
      note: `${stats.recentJobs} added in the last 30 days`,
      accent: 'from-emerald-500/20 via-emerald-500/5 to-transparent',
      iconClass: 'bg-emerald-500/15 text-emerald-700',
    },
    {
      label: 'Blogs',
      value: stats.blogs,
      href: '/admin/blogs',
      icon: FileText,
      note: `${stats.recentBlogs} published recently`,
      accent: 'from-rose-500/20 via-rose-500/5 to-transparent',
      iconClass: 'bg-rose-500/15 text-rose-700',
    },
    {
      label: 'Ads',
      value: stats.ads,
      href: '/admin/ads',
      icon: Megaphone,
      note: `${stats.recentAds} added in the last 30 days`,
      accent: 'from-stone-900/15 via-stone-900/5 to-transparent',
      iconClass: 'bg-stone-900/10 text-stone-800',
    },
  ]

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-foreground sm:text-3xl lg:text-4xl">Dashboard</h1>
          <p className="mt-1.5 text-sm text-muted-foreground lg:text-base">
            A quick view of how your content, inventory, and traffic are performing.
          </p>
        </div>

        <Card className="border-primary/20 bg-primary/5 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Overview
              </p>
              <p className="text-sm text-foreground">
                {loading ? 'Loading analytics...' : `${totalContent} total managed items across the site`}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon

          return (
            <Link
              key={card.href}
              href={card.href}
              className="block rounded-xl transition-transform hover:-translate-y-0.5"
            >
              <Card className={`h-full border-border/80 bg-[linear-gradient(135deg,var(--tw-gradient-stops))] ${card.accent} p-3.5 sm:p-4 hover:border-primary/40 hover:shadow-md`}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{card.label}</p>
                    <p className="mt-1 text-xl font-bold text-primary sm:text-2xl lg:text-[1.75rem]">
                      {loading ? '...' : card.value}
                    </p>
                  </div>
                  <div className={`flex h-9 w-9 items-center justify-center rounded-full ${card.iconClass}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {loading ? 'Fetching data...' : card.note}
                </p>
              </Card>
            </Link>
          )
        })}
      </div>

      <SubscriptionEarnings />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Link href="/admin/tools" className="block rounded-xl transition-transform hover:-translate-y-0.5">
          <Card className="border-border/80 bg-card p-4 hover:border-primary/40 hover:shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Tools</p>
                <h2 className="mt-1 font-serif text-xl font-bold text-foreground">Manage CV, ATS, and templates</h2>
                <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                  Keep CV Optimizer and ATS limits in one place, and control which Build CV templates users can access.
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Wrench className="h-5 w-5" />
              </div>
            </div>
          </Card>
        </Link>

        <Link href="/admin/mobile-app" className="block rounded-xl transition-transform hover:-translate-y-0.5">
          <Card className="border-border/80 bg-card p-4 hover:border-primary/40 hover:shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Shop</p>
                <h2 className="mt-1 font-serif text-xl font-bold text-foreground">Manage points, templates, and rewards</h2>
                <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                  Control point packs, premium template unlock items, rewarded ad rewards, and catalog ordering from the admin panel.
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <ShoppingBag className="h-5 w-5" />
              </div>
            </div>
          </Card>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="border-border/80 bg-card p-3.5 sm:p-4">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-lg font-bold text-foreground">Visitor Analytics</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Live website traffic from Google Analytics.
              </p>
            </div>
            <div className="flex shrink-0 rounded-full border border-border bg-muted/60 p-1">
              {analyticsRangeOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setAnalyticsRange(option.value)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                    analyticsRange === option.value
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-background hover:text-foreground'
                  }`}
                  aria-pressed={analyticsRange === option.value}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {!visitorAnalytics.configured ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-sm leading-7 text-muted-foreground">
              {analyticsLoading
                ? 'Loading visitor analytics...'
                : visitorAnalytics.error ||
                  'Visitor analytics is not configured yet. Add GA_PROPERTY_ID, GA_CLIENT_EMAIL, and GA_PRIVATE_KEY in your environment, then grant that service account access to your GA4 property.'}
            </div>
          ) : (
            <>
              <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Users className="h-4 w-4 text-emerald-700" />
                    Visitors
                  </div>
                  <p className="mt-1 text-xl font-bold text-foreground">
                    {visitorAnalytics.summary?.activeUsers ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Eye className="h-4 w-4 text-rose-700" />
                    Pageviews
                  </div>
                  <p className="mt-1 text-xl font-bold text-foreground">
                    {visitorAnalytics.summary?.pageViews ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200/80 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-stone-950/30">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <TimerReset className="h-4 w-4 text-stone-700" />
                    Sessions
                  </div>
                  <p className="mt-1 text-xl font-bold text-foreground">
                    {visitorAnalytics.summary?.sessions ?? 0}
                  </p>
                </div>
              </div>

              <ChartContainer config={chartConfig} className="mt-4 h-[220px] w-full">
                <LineChart data={visitorAnalytics.dailyVisitors} margin={{ left: 0, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Line
                    type="monotone"
                    dataKey="activeUsers"
                    stroke="var(--color-activeUsers)"
                    strokeWidth={3}
                    dot={{ r: 3, fill: '#0f7a3a', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#0f7a3a', stroke: '#dcfce7', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pageViews"
                    stroke="var(--color-pageViews)"
                    strokeWidth={3}
                    dot={{ r: 3, fill: '#d62828', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#d62828', stroke: '#ffe4e6', strokeWidth: 2 }}
                  />
                </LineChart>
              </ChartContainer>
            </>
          )}
        </Card>

        <Card className="border-border/80 bg-card p-3.5 sm:p-4">
          <h2 className="font-serif text-lg font-bold text-foreground">Recent Activity</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            New items created in the last 30 days.
          </p>

          <ChartContainer config={chartConfig} className="mt-4 h-[210px] w-full">
            <BarChart data={activityData} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" />} />
              <Bar dataKey="items" fill="var(--color-items)" radius={[10, 10, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="border-border/80 bg-card p-3.5 sm:p-4">
          <h2 className="font-serif text-lg font-bold text-foreground">Top Pages</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Most viewed pages from Google Analytics in {selectedAnalyticsRange.description}.
          </p>

          {!visitorAnalytics.configured ? (
            <div className="mt-6 rounded-xl border border-dashed border-border p-5 text-sm leading-7 text-muted-foreground">
              {analyticsLoading
                ? 'Loading top pages...'
                : visitorAnalytics.error || 'Connect the Google Analytics Data API to show top pages here.'}
            </div>
          ) : (
            <ChartContainer config={chartConfig} className="mt-4 h-[220px] w-full">
              <BarChart data={topPagesData} layout="vertical" margin={{ left: 16, right: 8, top: 8, bottom: 8 }}>
                <CartesianGrid horizontal={false} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                <YAxis
                  dataKey="shortPage"
                  type="category"
                  tickLine={false}
                  axisLine={false}
                  width={96}
                />
                <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" />} />
                <Bar dataKey="pageViews" fill="var(--color-pageViews)" radius={[0, 10, 10, 0]} />
              </BarChart>
            </ChartContainer>
          )}
        </Card>

        <Card className="border-border/80 bg-card p-3.5 sm:p-4">
          <h2 className="font-serif text-lg font-bold text-foreground">Traffic Sources</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Visitor sessions by key referral source over {selectedAnalyticsRange.description}.
          </p>

          {!visitorAnalytics.configured ? (
            <div className="mt-6 rounded-xl border border-dashed border-border p-5 text-sm leading-7 text-muted-foreground">
              {analyticsLoading
                ? 'Loading traffic sources...'
                : visitorAnalytics.error || 'Connect the Google Analytics Data API to show traffic sources here.'}
            </div>
          ) : (
            <>
              <ChartContainer config={chartConfig} className="mt-4 h-[220px] w-full">
                <LineChart data={visitorAnalytics.trafficSourcesDaily} margin={{ left: 0, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Line type="monotone" dataKey="direct" stroke="var(--color-direct)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="bing" stroke="var(--color-bing)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="facebook" stroke="var(--color-facebook)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="google" stroke="var(--color-google)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="x" stroke="var(--color-x)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="instagram" stroke="var(--color-instagram)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="linkedin" stroke="var(--color-linkedin)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="other" stroke="var(--color-other)" strokeWidth={3} dot={false} />
                </LineChart>
              </ChartContainer>

              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {trafficSourcesData.map((source) => (
                  <div key={source.source} className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: source.color }} />
                      <span className="text-foreground">{source.source}</span>
                    </div>
                    <span className="font-semibold text-foreground">{source.sessions}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
