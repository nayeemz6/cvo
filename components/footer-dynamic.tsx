'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { AdSlot } from '@/components/ads/ad-slot'
import { SiteLogo } from '@/components/site-logo'

interface SiteConfig {
  companyName: string
  description?: string
  companyDescription?: string
  copyrightYear: number
  poweredByName?: string
  poweredByUrl?: string
  footerPageIds?: string[]
  productLinks?: FooterExternalLink[]
  showPreferredSource?: boolean
  socialLinks: {
    twitter?: string
    linkedin?: string
    facebook?: string
    instagram?: string
  }
}

interface FooterPage {
  id: string
  title: string
  slug: string
}

interface FooterExternalLink {
  label: string
  url: string
}

interface BuiltInVisibility {
  cvoptimizer?: boolean
  'ats-checker'?: boolean
  jobs?: boolean
  about?: boolean
  blog?: boolean
  contact?: boolean
}

const defaultConfig: SiteConfig = {
  companyName: 'CVOPTIMIZER',
  companyDescription: 'Tools for CV optimization, ATS checks, CV building, and tailored cover letters.',
  copyrightYear: new Date().getFullYear(),
  poweredByName: '',
  poweredByUrl: '',
  footerPageIds: [],
  productLinks: [],
  socialLinks: {
    twitter: '#',
    linkedin: '#',
    facebook: '#',
    instagram: '#',
  },
}

function isRealLink(value?: string) {
  return Boolean(value && value.trim() && value.trim() !== '#')
}

export function FooterDynamic() {
  const [config, setConfig] = useState<SiteConfig>(defaultConfig)
  const [footerPages, setFooterPages] = useState<FooterPage[]>([])
  const [builtInVisibility, setBuiltInVisibility] = useState<BuiltInVisibility>({})

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const response = await fetch('/api/public/footer-config')

        if (!response.ok) {
          throw new Error(`Failed to load footer config: ${response.status}`)
        }

        const payload = (await response.json()) as {
          config?: Partial<SiteConfig>
          pages?: FooterPage[]
          builtIn?: BuiltInVisibility
        }

        if (payload.config) {
          setConfig((current) => ({
            ...current,
            ...payload.config,
            socialLinks: {
              ...current.socialLinks,
              ...(payload.config?.socialLinks || {}),
            },
            footerPageIds: Array.isArray(payload.config?.footerPageIds)
              ? payload.config.footerPageIds
              : current.footerPageIds,
            productLinks: Array.isArray(payload.config?.productLinks)
              ? payload.config.productLinks
              : current.productLinks,
          }))
        }

        setFooterPages(Array.isArray(payload.pages) ? payload.pages : [])
        setBuiltInVisibility(payload.builtIn || {})
      } catch (error) {
        console.error('Error fetching footer config:', error)
        setFooterPages([])
        setBuiltInVisibility({})
      }
    }

    void fetchConfig()
  }, [])

  const socialLinks = config.socialLinks || defaultConfig.socialLinks
  const description =
    config.description || config.companyDescription || defaultConfig.companyDescription || ''
  const selectedFooterPages = footerPages.filter(
    (page) => config.footerPageIds?.includes(page.id) || config.footerPageIds?.includes(page.slug)
  )
  const getPageHref = (slug: string) => (slug === 'privacy' || slug === 'terms' ? `/${slug}` : `/pages/${slug}`)
  const activeSocialLinks = [
    { label: 'Twitter', href: socialLinks.twitter },
    { label: 'LinkedIn', href: socialLinks.linkedin },
    { label: 'Facebook', href: socialLinks.facebook },
    { label: 'Instagram', href: socialLinks.instagram },
  ].filter((item) => isRealLink(item.href))
  const poweredByName = config.poweredByName?.trim() || ''
  const poweredByUrl = config.poweredByUrl?.trim() || ''
  const hasPoweredByLink = isRealLink(poweredByUrl)
  const isBuiltInPageVisible = (page: keyof BuiltInVisibility) => builtInVisibility[page] !== false
  const productLinks = (config.productLinks || [])
    .map((item) => ({
      label: item.label?.trim() || '',
      url: item.url?.trim() || '',
    }))
    .filter((item) => item.label && isRealLink(item.url))

  return (
    <footer className="border-t border-border bg-foreground text-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-10 border-b border-gray-800 pb-8">
          <AdSlot slotName="footer-banner" className="flex justify-center" />
        </div>

        <div className="mb-8 grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="flex flex-col gap-4">
            <SiteLogo src="/footer-logo.png" alt="CVO footer logo" className="[&>img]:h-16 [&>img]:sm:h-20" />
            <p className="text-sm text-gray-400">{description}</p>
            {config.showPreferredSource === true ? (
              <a
                href="https://www.google.com/preferences/source?q=cvoptimizer.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-white underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                Add us as a preferred source on Google
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </div>

          <div>
            <h3 className="mb-4 font-serif font-semibold">Product</h3>
            <ul className="space-y-2 text-sm">
              {isBuiltInPageVisible('cvoptimizer') ? (
                <li>
                  <Link href="/cvoptimizer" className="text-gray-400 transition hover:text-white">
                    CV Optimizer
                  </Link>
                </li>
              ) : null}
              {isBuiltInPageVisible('ats-checker') ? (
                <li>
                  <Link href="/ats-checker" className="text-gray-400 transition hover:text-white">
                    ATS Checker
                  </Link>
                </li>
              ) : null}
              {isBuiltInPageVisible('jobs') ? (
                <li>
                  <Link href="/jobs" className="text-gray-400 transition hover:text-white">
                    Job Board
                  </Link>
                </li>
              ) : null}
              {productLinks.map((item) => (
                <li key={`${item.label}-${item.url}`}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-gray-400 transition hover:text-white"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 font-serif font-semibold">Company</h3>
            <ul className="space-y-2 text-sm">
              {isBuiltInPageVisible('about') ? (
                <li>
                  <Link href="/about" className="text-gray-400 transition hover:text-white">
                    About
                  </Link>
                </li>
              ) : null}
              {isBuiltInPageVisible('blog') ? (
                <li>
                  <Link href="/blog" className="text-gray-400 transition hover:text-white">
                    Blog
                  </Link>
                </li>
              ) : null}
              {isBuiltInPageVisible('contact') ? (
                <li>
                  <Link href="/contact" className="text-gray-400 transition hover:text-white">
                    Contact
                  </Link>
                </li>
              ) : null}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 font-serif font-semibold">Legal</h3>
            <ul className="space-y-2 text-sm">
              {selectedFooterPages.length > 0 ? (
                selectedFooterPages.map((page) => (
                  <li key={page.id}>
                    <Link href={getPageHref(page.slug)} className="text-gray-400 transition hover:text-white">
                      {page.title}
                    </Link>
                  </li>
                ))
              ) : null}
            </ul>
          </div>
        </div>

        <div className="border-t border-gray-800 pt-8">
          <div className="flex flex-col items-center justify-between md:flex-row">
            <div className="flex flex-col items-center gap-2 text-center md:items-start md:text-left">
              <p className="text-sm text-gray-400">
                {'\u00A9'} {config.copyrightYear} {config.companyName}. All rights reserved.
              </p>
              {poweredByName ? (
                hasPoweredByLink ? (
                  <a
                    href={poweredByUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-gray-400 transition hover:text-white"
                  >
                    Powered by {poweredByName}
                  </a>
                ) : (
                  <p className="text-sm text-gray-400">Powered by {poweredByName}</p>
                )
              ) : null}
            </div>
            {activeSocialLinks.length > 0 ? (
              <div className="mt-4 flex gap-6 md:mt-0">
                {activeSocialLinks.map((item) => (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-gray-400 transition hover:text-white"
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  )
}
