import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import { siteConfig } from '@/lib/seo'
import { SiteShell } from '@/components/site-shell'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { PremiumProvider } from '@/lib/premium-context'
import { UserAuthProvider } from '@/lib/user-auth-context'
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import './globals.css'

const googleAnalyticsId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-2WEQ8CNZNT'

function parseHtmlAttributes(input: string) {
  const attributes: Record<string, string | boolean> = {}
  const attributePattern = /([:@\w-]+)(?:=(["'])(.*?)\2)?/g

  for (const match of input.matchAll(attributePattern)) {
    const [, rawName, , rawValue] = match

    if (!rawName) {
      continue
    }

    const normalizedName = rawName === 'class' ? 'className' : rawName
    attributes[normalizedName] = rawValue ?? true
  }

  return attributes
}

function renderConfigMarkup(markup: string, scope: 'head' | 'body'): ReactNode[] {
  if (!markup.trim()) {
    return []
  }

  const nodes: ReactNode[] = []
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
  const metaPattern = /<meta\b([^>]*)\/?>/gi
  const linkPattern = /<link\b([^>]*)\/?>/gi
  const noscriptPattern = /<noscript\b([^>]*)>([\s\S]*?)<\/noscript>/gi

  for (const [index, match] of Array.from(markup.matchAll(scriptPattern)).entries()) {
    const attributes = parseHtmlAttributes(match[1] || '')
    nodes.push(<script key={`${scope}-script-${index}`} {...attributes} dangerouslySetInnerHTML={{ __html: match[2] || '' }} />)
  }

  if (scope === 'head') {
    for (const [index, match] of Array.from(markup.matchAll(metaPattern)).entries()) {
      nodes.push(<meta key={`${scope}-meta-${index}`} {...parseHtmlAttributes(match[1] || '')} />)
    }

    for (const [index, match] of Array.from(markup.matchAll(linkPattern)).entries()) {
      nodes.push(<link key={`${scope}-link-${index}`} {...parseHtmlAttributes(match[1] || '')} />)
    }
  }

  if (scope === 'body') {
    for (const [index, match] of Array.from(markup.matchAll(noscriptPattern)).entries()) {
      nodes.push(<noscript key={`${scope}-noscript-${index}`} dangerouslySetInnerHTML={{ __html: match[2] || '' }} />)
    }
  }

  return nodes
}

export const metadata: Metadata = {
  title: siteConfig.name,
  description: siteConfig.description,
  metadataBase: new URL(siteConfig.url),
  alternates: {
    canonical: siteConfig.url,
  },
  openGraph: {
    title: siteConfig.name,
    description: siteConfig.description,
    url: siteConfig.url,
    type: 'website',
    images: [
      {
        url: siteConfig.ogImage,
        width: 1200,
        height: 630,
        alt: siteConfig.name,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.name,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
  },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
  keywords: ['CV optimizer', 'ATS checker', 'resume builder', 'job search', 'career'],
  robots: 'index, follow',
}

export const viewport = {
  themeColor: '#007A3D',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
}

async function getLayoutSiteConfig() {
  try {
    const db = getFirebaseAdminDb()
    const [headSnapshot, bodySnapshot, adsenseSnapshot] = await Promise.all([
      db.collection('site_config').doc('head_scripts').get(),
      db.collection('site_config').doc('body_start_scripts').get(),
      db.collection('site_config').doc('adsense').get(),
    ])
    const headData = headSnapshot.exists ? headSnapshot.data() : null
    const bodyData = bodySnapshot.exists ? bodySnapshot.data() : null
    const adsenseData = adsenseSnapshot.exists ? adsenseSnapshot.data() : null

    return {
      headScripts: (headData?.code as string | undefined) || '',
      bodyScripts: (bodyData?.code as string | undefined) || '',
      adsenseId: (adsenseData?.publisherId as string | undefined) || '',
    }
  } catch (error) {
    console.error('Failed to load layout site config:', error)

    return {
      headScripts: '',
      bodyScripts: '',
      adsenseId: '',
    }
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { headScripts, bodyScripts, adsenseId } = await getLayoutSiteConfig()
  const headScriptNodes = renderConfigMarkup(headScripts, 'head')
  const bodyScriptNodes = renderConfigMarkup(bodyScripts, 'body')
  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: siteConfig.name,
    url: siteConfig.url,
    description: siteConfig.description,
    logo: `${siteConfig.url}/logo.png`,
    sameAs: [siteConfig.links.twitter, siteConfig.links.linkedin].filter(Boolean),
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {headScriptNodes}
        {adsenseId ? (
          <Script
            id="google-adsense"
            strategy="afterInteractive"
            async
            crossOrigin="anonymous"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseId}`}
          />
        ) : null}
      </head>
      <body className="font-sans antialiased">
        {bodyScriptNodes}
        <ThemeProvider attribute="class" defaultTheme="light" forcedTheme="light" enableSystem={false} disableTransitionOnChange>
          <UserAuthProvider>
            <PremiumProvider>
              <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
              />
              <Script
                src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
                strategy="afterInteractive"
              />
              <Script id="google-analytics" strategy="afterInteractive">
                {`
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  window.gtag = gtag;
                  gtag('js', new Date());
                  gtag('config', '${googleAnalyticsId}');
                `}
              </Script>
              <SiteShell>{children}</SiteShell>
              <Toaster richColors position="top-right" />
              <Analytics />
            </PremiumProvider>
          </UserAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
