'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { AdSlot } from '@/components/ads/ad-slot'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Crown, Menu, UserCircle2, X } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useUserAuth } from '@/lib/user-auth-context'
import { usePremium } from '@/lib/premium-context'
import { LoginDialog } from '@/components/auth/login-dialog'
import { SiteLogo } from '@/components/site-logo'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'

interface HeaderConfig {
  showNavigation: boolean
  ctaButton: string
  ctaLink: string
  builtIn?: Partial<Record<'cvoptimizer' | 'ats-checker' | 'jobs' | 'blog' | 'about', boolean>>
}

export function HeaderDynamic() {
  const router = useRouter()
  const { user, profile, logout, loading: authLoading } = useUserAuth()
  const { premiumEnabled, isPremiumUser, isLoading: premiumLoading, openPremiumDialog } = usePremium()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [config, setConfig] = useState<HeaderConfig>({
    showNavigation: true,
    ctaButton: 'Get Started',
    ctaLink: '/cvoptimizer',
    builtIn: {
      cvoptimizer: true,
      'ats-checker': true,
      jobs: true,
      blog: true,
      about: true,
    },
  })
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [authDialogMode, setAuthDialogMode] = useState<'login' | 'signup'>('login')

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const response = await fetch('/api/public/header-config', { cache: 'no-store' })

        if (!response.ok) {
          throw new Error(`Failed to load header config: ${response.status}`)
        }

        const configData = (await response.json()) as Partial<HeaderConfig>
        if (configData) {
          setConfig((current) => ({
            ...current,
            ...configData,
          }))
        }
      } catch (error) {
        console.error('Error fetching header config:', error)
      }
    }

    fetchConfig()
  }, [])

  const initials =
    profile?.displayName
      ?.split(' ')
      .map((part) => part.charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase() ||
    user?.email?.slice(0, 2).toUpperCase() ||
    'U'
  const avatarSrc = profile?.avatarUrl || user?.photoURL || undefined
  const builtInVisibility = {
    cvoptimizer: config.builtIn?.cvoptimizer !== false,
    'ats-checker': config.builtIn?.['ats-checker'] !== false,
    jobs: config.builtIn?.jobs !== false,
    blog: config.builtIn?.blog !== false,
    about: config.builtIn?.about !== false,
  }

  const handleLogout = async () => {
    await logout()
    setMobileMenuOpen(false)
    router.push('/')
  }

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-16 items-center justify-between gap-3 py-2">
            {/* Logo */}
            <SiteLogo className="shrink-0" priority />

            {/* Desktop Navigation */}
            {config.showNavigation && (
              <nav className="hidden md:flex items-center gap-8">
                {builtInVisibility.cvoptimizer ? (
                  <Link href="/cvoptimizer" className="text-foreground hover:text-primary transition">
                    CV Optimizer
                  </Link>
                ) : null}
                {builtInVisibility['ats-checker'] ? (
                  <Link href="/ats-checker" className="text-foreground hover:text-primary transition">
                    ATS Checker
                  </Link>
                ) : null}
                {builtInVisibility.jobs ? (
                  <Link href="/jobs" className="text-foreground hover:text-primary transition">
                    Jobs
                  </Link>
                ) : null}
                {builtInVisibility.blog ? (
                  <Link href="/blog" className="text-foreground hover:text-primary transition">
                    Blog
                  </Link>
                ) : null}
                {builtInVisibility.about ? (
                  <Link href="/about" className="text-foreground hover:text-primary transition">
                    About
                  </Link>
                ) : null}
              </nav>
            )}

            {/* CTA Buttons - Desktop */}
            <div className="hidden md:flex items-center gap-3">
              {authLoading ? null : user ? (
                <>
                  {!premiumLoading && premiumEnabled && !isPremiumUser ? (
                    <Button
                      variant="outline"
                      className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      onClick={openPremiumDialog}
                    >
                      <>
                        <Crown className="h-4 w-4" />
                        Get Pro
                      </>
                    </Button>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="flex items-center gap-3 rounded-full border border-border px-2 py-1 hover:bg-accent"
                      >
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={avatarSrc} alt={profile?.displayName || 'User'} />
                          <AvatarFallback>{initials}</AvatarFallback>
                        </Avatar>
                        <div className="hidden text-left lg:block">
                          <p className="text-sm font-medium">{profile?.displayName || profile?.email || user.email || 'Profile'}</p>
                          <p className="text-xs text-muted-foreground">{profile?.email || user.email}</p>
                        </div>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      {premiumEnabled && isPremiumUser ? (
                        <>
                          <DropdownMenuLabel className="flex items-center gap-2 text-amber-700">
                            <Crown className="h-4 w-4" />
                            Pro Member
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                        </>
                      ) : null}
                      <DropdownMenuItem asChild>
                        <Link href="/profile">My Profile</Link>
                      </DropdownMenuItem>
                      {builtInVisibility.jobs ? (
                        <DropdownMenuItem asChild>
                          <Link href="/profile#wishlist">Saved Jobs</Link>
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={handleLogout}>Sign Out</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setAuthDialogMode('login')
                      setAuthDialogOpen(true)
                    }}
                  >
                    Sign In
                  </Button>
                  {!premiumLoading && premiumEnabled ? (
                    <Button
                      variant="outline"
                      className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      onClick={openPremiumDialog}
                    >
                      <>
                        <Crown className="h-4 w-4" />
                        Get Pro
                      </>
                    </Button>
                  ) : null}
                  <Button asChild>
                    <Link href={config.ctaLink}>{config.ctaButton}</Link>
                  </Button>
                </>
              )}
            </div>

            {/* Mobile Menu Button */}
            {config.showNavigation && (
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="rounded-lg p-2 transition hover:bg-secondary md:hidden"
                    aria-label="Toggle menu"
                    aria-expanded={mobileMenuOpen}
                  >
                    {mobileMenuOpen ? (
                      <X className="h-6 w-6" />
                    ) : (
                      <Menu className="h-6 w-6" />
                    )}
                  </button>
                </SheetTrigger>

                <SheetContent side="left" className="w-[88vw] max-w-[340px] p-0 md:hidden" aria-describedby="site-nav-description">
                  <SheetHeader className="border-b border-border px-4 py-4 text-left">
                    <SheetTitle className="sr-only">Site Navigation</SheetTitle>
                    <SheetDescription id="site-nav-description" className="sr-only">
                      Browse the main sections of the website on mobile.
                    </SheetDescription>
                    <SiteLogo priority />
                  </SheetHeader>

                  <div className="flex h-full flex-col overflow-y-auto px-4 py-4">
                    <nav className="flex flex-col gap-1">
                      {builtInVisibility.cvoptimizer ? (
                        <Link href="/cvoptimizer" className="rounded-xl px-3 py-3 text-foreground transition hover:bg-secondary" onClick={() => setMobileMenuOpen(false)}>
                          CV Optimizer
                        </Link>
                      ) : null}
                      {builtInVisibility['ats-checker'] ? (
                        <Link href="/ats-checker" className="rounded-xl px-3 py-3 text-foreground transition hover:bg-secondary" onClick={() => setMobileMenuOpen(false)}>
                          ATS Checker
                        </Link>
                      ) : null}
                      {builtInVisibility.jobs ? (
                        <Link href="/jobs" className="rounded-xl px-3 py-3 text-foreground transition hover:bg-secondary" onClick={() => setMobileMenuOpen(false)}>
                          Jobs
                        </Link>
                      ) : null}
                      {builtInVisibility.blog ? (
                        <Link href="/blog" className="rounded-xl px-3 py-3 text-foreground transition hover:bg-secondary" onClick={() => setMobileMenuOpen(false)}>
                          Blog
                        </Link>
                      ) : null}
                      {builtInVisibility.about ? (
                        <Link href="/about" className="rounded-xl px-3 py-3 text-foreground transition hover:bg-secondary" onClick={() => setMobileMenuOpen(false)}>
                          About
                        </Link>
                      ) : null}
                    </nav>

                    <div className="mt-4 border-t border-border pt-4">
                      {authLoading ? null : user ? (
                        <div className="space-y-3">
                          <div className="flex items-center gap-3 rounded-xl border border-border p-3">
                            <Avatar className="h-10 w-10">
                              <AvatarImage src={avatarSrc} alt={profile?.displayName || 'User'} />
                              <AvatarFallback>{initials}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{profile?.displayName || profile?.email || user.email || 'Profile'}</p>
                              <p className="truncate text-xs text-muted-foreground">{profile?.email || user.email}</p>
                            </div>
                          </div>
                          {premiumEnabled && isPremiumUser ? (
                            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                              <Crown className="h-4 w-4" />
                              Pro Member
                            </div>
                          ) : null}
                          {!premiumLoading && premiumEnabled && !isPremiumUser ? (
                            <Button
                              variant="outline"
                              className="w-full border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              onClick={() => {
                                setMobileMenuOpen(false)
                                openPremiumDialog()
                              }}
                            >
                              <>
                                <Crown className="h-4 w-4" />
                                Get Pro
                              </>
                            </Button>
                          ) : null}
                          <Button variant="outline" asChild className="w-full justify-start">
                            <Link href="/profile" onClick={() => setMobileMenuOpen(false)}>
                              <UserCircle2 className="h-4 w-4" />
                              My Profile
                            </Link>
                          </Button>
                          {builtInVisibility.jobs ? (
                            <Button variant="outline" asChild className="w-full justify-start">
                              <Link href="/profile#wishlist" onClick={() => setMobileMenuOpen(false)}>
                                Saved Jobs
                              </Link>
                            </Button>
                          ) : null}
                          <Button variant="destructive" className="w-full" onClick={handleLogout}>
                            Sign Out
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          <Button
                            variant="ghost"
                            className="w-full"
                            onClick={() => {
                              setAuthDialogMode('login')
                              setAuthDialogOpen(true)
                              setMobileMenuOpen(false)
                            }}
                          >
                            Sign In
                          </Button>
                          {!premiumLoading && premiumEnabled ? (
                            <Button
                              variant="outline"
                              className="w-full border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              onClick={() => {
                                setMobileMenuOpen(false)
                                openPremiumDialog()
                              }}
                            >
                              <>
                                <Crown className="h-4 w-4" />
                                Get Pro
                              </>
                            </Button>
                          ) : null}
                          <Button className="w-full" asChild>
                            <Link href={config.ctaLink} onClick={() => setMobileMenuOpen(false)}>
                              {config.ctaButton}
                            </Link>
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            )}
          </div>

        </div>
      </header>

      <div className="border-b border-border bg-background/95 py-3 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <AdSlot slotName="header-banner" className="flex justify-center" />
        </div>
      </div>

      <LoginDialog
        open={authDialogOpen}
        onOpenChange={setAuthDialogOpen}
        defaultMode={authDialogMode}
      />
    </>
  )
}
