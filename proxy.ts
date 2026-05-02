import { NextResponse, type NextRequest } from 'next/server'

type VisibilityResponse = {
  builtIn?: Partial<Record<string, boolean>>
}

const BUILT_IN_ROUTE_MAP: Array<{ pageId: string; match: (pathname: string) => boolean }> = [
  { pageId: 'home', match: (pathname) => pathname === '/' },
  { pageId: 'about', match: (pathname) => pathname === '/about' },
  { pageId: 'contact', match: (pathname) => pathname === '/contact' },
  { pageId: 'cvoptimizer', match: (pathname) => pathname === '/cvoptimizer' },
  { pageId: 'ats-checker', match: (pathname) => pathname === '/ats-checker' },
  { pageId: 'premium', match: (pathname) => pathname === '/premium' },
  { pageId: 'jobs', match: (pathname) => pathname === '/jobs' || pathname.startsWith('/jobs/') },
  { pageId: 'blog', match: (pathname) => pathname === '/blog' || pathname.startsWith('/blog/') },
]

async function fetchBuiltInVisibility(request: NextRequest) {
  const response = await fetch(`${request.nextUrl.origin}/api/public/page-visibility`, {
    headers: {
      'x-page-visibility-check': '1',
    },
    cache: 'no-store',
  })

  if (!response.ok) {
    return {}
  }

  const payload = (await response.json()) as VisibilityResponse
  return payload.builtIn || {}
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const matchedRoute = BUILT_IN_ROUTE_MAP.find((route) => route.match(pathname))

  if (!matchedRoute) {
    return NextResponse.next()
  }

  try {
    const visibility = await fetchBuiltInVisibility(request)

    if (visibility[matchedRoute.pageId] === false) {
      return NextResponse.rewrite(new URL('/_not-found', request.url))
    }
  } catch (error) {
    console.error('Page visibility proxy check failed:', error)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/', '/about', '/contact', '/cvoptimizer', '/ats-checker', '/premium', '/jobs/:path*', '/blog/:path*'],
}
