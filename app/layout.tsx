import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Script from 'next/script'
import { unstable_cache } from 'next/cache'
import { Analytics } from '@vercel/analytics/next'
import { getSiteSeoConfig, siteConfig } from '@/lib/seo'
import { SiteShell } from '@/components/site-shell'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { PremiumProvider } from '@/lib/premium-context'
import { UserAuthProvider } from '@/lib/user-auth-context'
import { MarketingPreferences } from '@/components/marketing-preferences'
import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { parseSafeHeadMarkup } from '@/lib/integration-markup'
import './globals.css'

const googleAnalyticsId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-2WEQ8CNZNT'

function renderConfigMarkup(markup: string): ReactNode[] {
  if (!markup.trim()) {
    return []
  }

  return parseSafeHeadMarkup(markup).nodes.map((node, index) =>
    node.type === 'script' ? (
      <script
        key={`head-script-${index}`}
        src={node.src}
        async={node.async}
        defer={node.defer}
        crossOrigin={node.crossOrigin}
      />
    ) : (
      <meta key={`head-meta-${index}`} name={node.name} content={node.content} />
    )
  )
}

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSiteSeoConfig()

  return {
    title: seo.siteTitle,
    description: seo.siteDescription,
    metadataBase: new URL(seo.canonicalUrl),
    alternates: {
      canonical: seo.canonicalUrl,
    },
    openGraph: {
      title: seo.socialTitle,
      description: seo.socialDescription,
      url: seo.canonicalUrl,
      siteName: seo.siteName,
      type: 'website',
      images: [
        {
          url: seo.socialImage,
          width: 1200,
          height: 630,
          alt: seo.socialTitle,
        },
      ],
    },
    twitter: {
      card: seo.twitterCard,
      title: seo.socialTitle,
      description: seo.socialDescription,
      images: [seo.socialImage],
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
    keywords: seo.keywords,
    robots: 'index, follow',
  }
}

export const viewport = {
  themeColor: '#007A3D',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
}

const getLayoutSiteConfig = unstable_cache(async () => {
  try {
    const db = getFirebaseAdminDb()
    const [headSnapshot, adsenseSnapshot] = await Promise.all([
      db.collection('site_config').doc('head_scripts').get(),
      db.collection('site_config').doc('adsense').get(),
    ])
    const headData = headSnapshot.exists ? headSnapshot.data() : null
    const adsenseData = adsenseSnapshot.exists ? adsenseSnapshot.data() : null

    return {
      headScripts: (headData?.code as string | undefined) || '',
      adsenseId: (adsenseData?.publisherId as string | undefined) || '',
    }
  } catch (error) {
    console.error('Failed to load layout site config:', error)

    return {
      headScripts: '',
      adsenseId: '',
    }
  }
}, ['layout-site-config'], { revalidate: 60 })

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { headScripts, adsenseId } = await getLayoutSiteConfig()
  const seo = await getSiteSeoConfig()
  const headScriptNodes = renderConfigMarkup(headScripts)
  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: seo.siteName,
    url: seo.canonicalUrl,
    description: seo.siteDescription,
    logo: `${seo.canonicalUrl}/logo.png`,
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
              <MarketingPreferences prompt />
              <Toaster richColors position="top-right" />
              <Analytics />
            </PremiumProvider>
          </UserAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
