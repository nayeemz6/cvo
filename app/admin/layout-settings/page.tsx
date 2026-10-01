'use client'

import { useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, setDoc, Timestamp } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { parseSafeHeadMarkup, validateBodyIntegrationMarkup } from '@/lib/integration-markup'

interface SocialLinks {
  linkedin: string
  twitter: string
  facebook: string
  instagram: string
}

interface HeaderData {
  showNavigation: boolean
  ctaButton: string
  ctaLink: string
}

interface FooterData {
  companyName: string
  description: string
  copyrightYear: number
  poweredByName: string
  poweredByUrl: string
  socialLinks: SocialLinks
  footerPageIds: string[]
  productLinks: FooterExternalLink[]
  showPreferredSource: boolean
}

interface FooterExternalLink {
  label: string
  url: string
}

interface SiteSeoData {
  siteName: string
  siteTitle: string
  siteDescription: string
  keywords: string
  canonicalUrl: string
  socialTitle: string
  socialDescription: string
  socialImage: string
  twitterCard: 'summary' | 'summary_large_image'
}

interface ManagedPage {
  id: string
  title: string
  slug: string
}

export default function LayoutSettingsPage() {
  const [headerData, setHeaderData] = useState<HeaderData>({
    showNavigation: true,
    ctaButton: 'Get Started',
    ctaLink: '/cvoptimizer',
  })
  const [headScripts, setHeadScripts] = useState('')
  const [bodyScripts, setBodyScripts] = useState('')
  const [adsenseId, setAdsenseId] = useState('')
  const [siteSeoData, setSiteSeoData] = useState<SiteSeoData>({
    siteName: 'CVOPTIMIZER',
    siteTitle: 'CVOPTIMIZER - CV Optimizer, ATS Checker & CV Builder',
    siteDescription:
      'Optimize your CV for a target job, check ATS compatibility, build a professional CV, and create tailored cover letters with CVOPTIMIZER.',
    keywords: 'CV optimizer, ATS checker, CV builder, cover letter generator, resume checker',
    canonicalUrl: process.env.NEXT_PUBLIC_SITE_URL || 'https://cvoptimizer.com',
    socialTitle: 'CVOPTIMIZER - Smarter CV and ATS Tools',
    socialDescription:
      'Optimize an existing CV, check job-description alignment, build a new CV, and create tailored cover letters.',
    socialImage: '/og-image.png',
    twitterCard: 'summary_large_image',
  })
  const [footerData, setFooterData] = useState<FooterData>({
    companyName: 'CVOPTIMIZER',
    description: 'Your AI-powered career companion',
    copyrightYear: new Date().getFullYear(),
    poweredByName: '',
    poweredByUrl: '',
    socialLinks: {
      linkedin: '',
      twitter: '',
      facebook: '',
      instagram: '',
    },
    footerPageIds: [],
    productLinks: [],
    showPreferredSource: false,
  })
  const [pages, setPages] = useState<ManagedPage[]>([])
  const [loading, setLoading] = useState(true)
  const [savingHeader, setSavingHeader] = useState(false)
  const [savingHead, setSavingHead] = useState(false)
  const [savingBody, setSavingBody] = useState(false)
  const [savingAdsense, setSavingAdsense] = useState(false)
  const [savingSeo, setSavingSeo] = useState(false)
  const [savingFooter, setSavingFooter] = useState(false)

  useEffect(() => {
    fetchSettings()
  }, [])

  const fetchSettings = async () => {
    try {
      const [headerDoc, headDoc, bodyDoc, adsenseDoc, seoDoc, footerDoc, pagesSnapshot] = await Promise.all([
        getDoc(doc(db, 'site_config', 'header')),
        getDoc(doc(db, 'site_config', 'head_scripts')),
        getDoc(doc(db, 'site_config', 'body_start_scripts')),
        getDoc(doc(db, 'site_config', 'adsense')),
        getDoc(doc(db, 'site_config', 'seo')),
        getDoc(doc(db, 'site_config', 'footer')),
        getDocs(collection(db, 'pages')),
      ])

      if (headerDoc.exists()) {
        const data = headerDoc.data()
        setHeaderData({
          showNavigation: data.showNavigation ?? true,
          ctaButton: data.ctaButton || 'Get Started',
          ctaLink: data.ctaLink || '/cvoptimizer',
        })
      }

      if (headDoc.exists()) setHeadScripts(headDoc.data().code || '')
      if (bodyDoc.exists()) setBodyScripts(bodyDoc.data().code || '')
      if (adsenseDoc.exists()) setAdsenseId(adsenseDoc.data().publisherId || '')
      if (seoDoc.exists()) {
        const data = seoDoc.data()
        setSiteSeoData((current) => ({
          ...current,
          siteName: data.siteName || current.siteName,
          siteTitle: data.siteTitle || current.siteTitle,
          siteDescription: data.siteDescription || current.siteDescription,
          keywords: Array.isArray(data.keywords) ? data.keywords.join(', ') : data.keywords || current.keywords,
          canonicalUrl: data.canonicalUrl || current.canonicalUrl,
          socialTitle: data.socialTitle || current.socialTitle,
          socialDescription: data.socialDescription || current.socialDescription,
          socialImage: data.socialImage || current.socialImage,
          twitterCard: data.twitterCard === 'summary' ? 'summary' : 'summary_large_image',
        }))
      }

      const customPages = pagesSnapshot.docs
        .map((page) => ({
          id: page.id,
          ...(page.data() as Omit<ManagedPage, 'id'>),
        }))
        .filter((page) => page.title && page.slug)
        .sort((a, b) => a.title.localeCompare(b.title))
      const validPageIds = new Set(customPages.map((page) => page.id))

      setPages(customPages)

      if (footerDoc.exists()) {
        const data = footerDoc.data()
        setFooterData({
          showPreferredSource: data.showPreferredSource === true,
          companyName: data.companyName || 'CVOPTIMIZER',
          description: data.description || 'Your AI-powered career companion',
          copyrightYear: data.copyrightYear || new Date().getFullYear(),
          poweredByName: data.poweredByName || '',
          poweredByUrl: data.poweredByUrl || '',
          socialLinks: data.socialLinks || {
            linkedin: '',
            twitter: '',
            facebook: '',
            instagram: '',
          },
          footerPageIds: Array.isArray(data.footerPageIds)
            ? data.footerPageIds.filter((pageId: string) => validPageIds.has(pageId))
            : [],
          productLinks: Array.isArray(data.productLinks)
            ? data.productLinks
                .map((link: Partial<FooterExternalLink>) => ({
                  label: typeof link.label === 'string' ? link.label : '',
                  url: typeof link.url === 'string' ? link.url : '',
                }))
                .filter((link: FooterExternalLink) => link.label.trim() || link.url.trim())
            : [],
        })
      }
    } catch (error) {
      console.error('Error fetching layout settings:', error)
      toast.error('Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const saveHeader = async () => {
    setSavingHeader(true)
    try {
      await setDoc(doc(db, 'site_config', 'header'), { ...headerData, updatedAt: Timestamp.now() })
      toast.success('Header settings saved successfully')
    } catch (error) {
      console.error('Error saving header settings:', error)
      toast.error('Failed to save header settings')
    } finally {
      setSavingHeader(false)
    }
  }

  const saveHeadScripts = async () => {
    const validation = parseSafeHeadMarkup(headScripts)
    if (validation.errors.length > 0) {
      toast.error(validation.errors[0])
      return
    }

    setSavingHead(true)
    try {
      await setDoc(doc(db, 'site_config', 'head_scripts'), { code: headScripts, updatedAt: Timestamp.now() })
      toast.success('Head scripts saved successfully')
    } catch (error) {
      console.error('Error saving head scripts:', error)
      toast.error('Failed to save head scripts')
    } finally {
      setSavingHead(false)
    }
  }

  const saveBodyScripts = async () => {
    const validationErrors = validateBodyIntegrationMarkup(bodyScripts)
    if (validationErrors.length > 0) {
      toast.error(validationErrors[0])
      return
    }

    setSavingBody(true)
    try {
      await setDoc(doc(db, 'site_config', 'body_start_scripts'), { code: bodyScripts, updatedAt: Timestamp.now() })
      toast.success('Body scripts saved successfully')
    } catch (error) {
      console.error('Error saving body scripts:', error)
      toast.error('Failed to save body scripts')
    } finally {
      setSavingBody(false)
    }
  }

  const saveAdsense = async () => {
    setSavingAdsense(true)
    try {
      await setDoc(doc(db, 'site_config', 'adsense'), { publisherId: adsenseId, updatedAt: Timestamp.now() })
      toast.success('AdSense ID saved successfully')
    } catch (error) {
      console.error('Error saving AdSense ID:', error)
      toast.error('Failed to save AdSense ID')
    } finally {
      setSavingAdsense(false)
    }
  }

  const saveSeo = async () => {
    setSavingSeo(true)
    try {
      await setDoc(doc(db, 'site_config', 'seo'), {
        ...siteSeoData,
        keywords: siteSeoData.keywords
          .split(',')
          .map((keyword) => keyword.trim())
          .filter(Boolean),
        updatedAt: Timestamp.now(),
      })
      toast.success('Site SEO and social preview settings saved successfully')
    } catch (error) {
      console.error('Error saving site SEO settings:', error)
      toast.error('Failed to save site SEO settings')
    } finally {
      setSavingSeo(false)
    }
  }

  const saveFooter = async () => {
    setSavingFooter(true)
    try {
      await setDoc(doc(db, 'site_config', 'footer'), {
        ...footerData,
        productLinks: footerData.productLinks
          .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
          .filter((link) => link.label && link.url),
        updatedAt: Timestamp.now(),
      })
      toast.success('Footer settings saved successfully')
    } catch (error) {
      console.error('Error saving footer settings:', error)
      toast.error('Failed to save footer settings')
    } finally {
      setSavingFooter(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 animate-pulse rounded bg-gray-200" />
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-64 animate-pulse rounded bg-gray-200" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-bold">Layout Settings</h1>
        <p className="text-muted-foreground">Control your site header, footer, scripts, and tracking.</p>
      </div>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Header Settings</h2>
          <p className="text-sm text-muted-foreground">Control navigation visibility and the main CTA shown in the live site header.</p>
        </div>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div>
            <label className="text-sm font-medium">Show Navigation</label>
            <p className="text-xs text-muted-foreground">Hide the desktop and mobile nav links while keeping the logo and account actions.</p>
          </div>
          <Switch
            checked={headerData.showNavigation}
            onCheckedChange={(checked) => setHeaderData((prev) => ({ ...prev, showNavigation: checked }))}
          />
        </div>

        <div>
          <label className="text-sm font-medium">CTA Button Label</label>
          <Input
            value={headerData.ctaButton}
            onChange={(e) => setHeaderData((prev) => ({ ...prev, ctaButton: e.target.value }))}
            placeholder="Get Started"
          />
        </div>

        <div>
          <label className="text-sm font-medium">CTA Link</label>
          <Input
            value={headerData.ctaLink}
            onChange={(e) => setHeaderData((prev) => ({ ...prev, ctaLink: e.target.value }))}
            placeholder="/cvoptimizer"
          />
        </div>

        <Button onClick={saveHeader} disabled={savingHeader} className="bg-primary">
          {savingHeader ? 'Saving...' : 'Save Header Settings'}
        </Button>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Header Scripts & Verification Codes</h2>
          <p className="text-sm text-muted-foreground">
            Add approved external Google scripts or site-verification meta tags. Inline JavaScript and unknown hosts are blocked.
          </p>
        </div>

        <Textarea
          value={headScripts}
          onChange={(e) => setHeadScripts(e.target.value)}
          className="min-h-48 font-mono text-xs"
        />

        <Button onClick={saveHeadScripts} disabled={savingHead} className="bg-primary">
          {savingHead ? 'Saving...' : 'Save Head Scripts'}
        </Button>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Body Start Scripts</h2>
          <p className="text-sm text-muted-foreground">
            Body HTML injection is disabled for security. Clear this field before saving.
          </p>
        </div>

        <Textarea
          value={bodyScripts}
          onChange={(e) => setBodyScripts(e.target.value)}
          className="min-h-24 font-mono text-xs"
        />

        <Button onClick={saveBodyScripts} disabled={savingBody} className="bg-primary">
          {savingBody ? 'Saving...' : 'Save Body Scripts'}
        </Button>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Google AdSense Publisher ID</h2>
          <p className="text-sm text-muted-foreground">Leave empty to disable global AdSense script injection.</p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Publisher ID</label>
          <Input
            value={adsenseId}
            onChange={(e) => setAdsenseId(e.target.value)}
            placeholder="ca-pub-XXXXXXXXXXXXXXXX"
            className="font-mono text-sm"
          />
        </div>

        <Button onClick={saveAdsense} disabled={savingAdsense} className="bg-primary">
          {savingAdsense ? 'Saving...' : 'Save AdSense ID'}
        </Button>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Site SEO & Social Preview</h2>
          <p className="text-sm text-muted-foreground">
            Controls the homepage Google result text and the default title, description, and image shown when your site link is shared.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="text-sm font-medium">Site Name</label>
            <Input
              value={siteSeoData.siteName}
              onChange={(event) => setSiteSeoData((prev) => ({ ...prev, siteName: event.target.value }))}
              placeholder="CVOPTIMIZER"
            />
          </div>
          <div>
            <label className="text-sm font-medium">Canonical Homepage URL</label>
            <Input
              value={siteSeoData.canonicalUrl}
              onChange={(event) => setSiteSeoData((prev) => ({ ...prev, canonicalUrl: event.target.value }))}
              placeholder="https://cvoptimizer.com"
            />
          </div>
        </div>

        <div>
          <label className="text-sm font-medium">Google Search Title</label>
          <Input
            value={siteSeoData.siteTitle}
            onChange={(event) => setSiteSeoData((prev) => ({ ...prev, siteTitle: event.target.value }))}
            placeholder="CVOPTIMIZER - AI-Powered CV Optimization & ATS Checker"
          />
          <p className="mt-1 text-xs text-muted-foreground">Recommended: 50-70 characters.</p>
        </div>

        <div>
          <label className="text-sm font-medium">Google Search Description</label>
          <Textarea
            value={siteSeoData.siteDescription}
            onChange={(event) => setSiteSeoData((prev) => ({ ...prev, siteDescription: event.target.value }))}
            rows={3}
            placeholder="Short description shown in search results."
          />
          <p className="mt-1 text-xs text-muted-foreground">Recommended: up to 160 characters. Google may still rewrite snippets sometimes.</p>
        </div>

        <div>
          <label className="text-sm font-medium">Keywords</label>
          <Input
            value={siteSeoData.keywords}
            onChange={(event) => setSiteSeoData((prev) => ({ ...prev, keywords: event.target.value }))}
            placeholder="CV optimizer, ATS checker, resume builder"
          />
          <p className="mt-1 text-xs text-muted-foreground">Comma-separated. These are minor SEO hints, not a ranking guarantee.</p>
        </div>

        <div>
          <label className="text-sm font-medium">Social Share Title</label>
          <Input
            value={siteSeoData.socialTitle}
            onChange={(event) => setSiteSeoData((prev) => ({ ...prev, socialTitle: event.target.value }))}
            placeholder="Title shown when sharing the homepage link"
          />
        </div>

        <div>
          <label className="text-sm font-medium">Social Share Description</label>
          <Textarea
            value={siteSeoData.socialDescription}
            onChange={(event) => setSiteSeoData((prev) => ({ ...prev, socialDescription: event.target.value }))}
            rows={3}
            placeholder="Description shown on Facebook, LinkedIn, X, and messaging apps."
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="text-sm font-medium">Social Share Image URL</label>
            <Input
              value={siteSeoData.socialImage}
              onChange={(event) => setSiteSeoData((prev) => ({ ...prev, socialImage: event.target.value }))}
              placeholder="/og-image.png or https://..."
            />
            <p className="mt-1 text-xs text-muted-foreground">Recommended: 1200 x 630 image.</p>
          </div>
          <div>
            <label className="text-sm font-medium">Twitter/X Card Type</label>
            <select
              value={siteSeoData.twitterCard}
              onChange={(event) =>
                setSiteSeoData((prev) => ({
                  ...prev,
                  twitterCard: event.target.value === 'summary' ? 'summary' : 'summary_large_image',
                }))
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="summary_large_image">Large image</option>
              <option value="summary">Small card</option>
            </select>
          </div>
        </div>

        <Button onClick={saveSeo} disabled={savingSeo} className="bg-primary">
          {savingSeo ? 'Saving...' : 'Save SEO & Social Preview'}
        </Button>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Footer Settings</h2>
          <p className="text-sm text-muted-foreground">Configure your footer content, branding, and footer pages.</p>
          <div className="mt-4 flex items-center justify-between gap-4">
            <label htmlFor="preferred-source" className="text-sm font-medium">
              Show Google Preferred Source link
            </label>
            <Switch
              id="preferred-source"
              checked={footerData.showPreferredSource}
              onCheckedChange={(checked) => setFooterData((prev) => ({ ...prev, showPreferredSource: checked }))}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Enable after confirming CVOPTIMIZER appears in Google's source preferences. This does not guarantee search placement.
          </p>
          <a href="https://www.google.com/preferences/source?q=cvoptimizer.com" target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">
            Check Google eligibility (opens in a new tab)
          </a>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium">Company Name</label>
            <Input
              value={footerData.companyName}
              onChange={(e) => setFooterData((prev) => ({ ...prev, companyName: e.target.value }))}
              placeholder="CVOPTIMIZER"
            />
          </div>
          <div>
            <label className="text-sm font-medium">Company Description</label>
            <Textarea
              value={footerData.description}
              onChange={(e) => setFooterData((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Your career companion"
              rows={3}
            />
          </div>
          <div>
            <label className="text-sm font-medium">Copyright Year</label>
            <Input
              type="number"
              value={footerData.copyrightYear}
              onChange={(e) =>
                setFooterData((prev) => ({ ...prev, copyrightYear: parseInt(e.target.value || '0', 10) || new Date().getFullYear() }))
              }
            />
          </div>
          <div>
            <label className="text-sm font-medium">Powered By Company Name</label>
            <Input
              value={footerData.poweredByName}
              onChange={(e) => setFooterData((prev) => ({ ...prev, poweredByName: e.target.value }))}
              placeholder="Your company name"
            />
          </div>
          <div>
            <label className="text-sm font-medium">Powered By Link</label>
            <Input
              value={footerData.poweredByUrl}
              onChange={(e) => setFooterData((prev) => ({ ...prev, poweredByUrl: e.target.value }))}
              placeholder="https://yourcompany.com"
            />
          </div>

          <div className="space-y-3 rounded-lg border p-4">
            <div>
              <label className="text-sm font-medium">Footer Pages</label>
              <p className="text-xs text-muted-foreground">
                Choose which pages created in Admin Pages should appear in the footer legal column.
              </p>
            </div>

            {pages.length === 0 ? (
              <p className="text-sm text-muted-foreground">No admin pages found yet. Create them in the Pages tab first.</p>
            ) : (
              <div className="space-y-3">
                {pages.map((page) => {
                  const checked = footerData.footerPageIds.includes(page.id)

                  return (
                    <label key={page.id} className="flex items-center gap-3 rounded-lg border p-3">
                      <Switch
                        checked={checked}
                        onCheckedChange={(nextChecked) =>
                          setFooterData((prev) => ({
                            ...prev,
                            footerPageIds: nextChecked
                              ? [...prev.footerPageIds, page.id]
                              : prev.footerPageIds.filter((pageId) => pageId !== page.id),
                          }))
                        }
                      />
                      <div className="flex-1">
                        <p className="text-sm font-medium">{page.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {`/pages/${page.slug}`}
                        </p>
                      </div>
                    </label>
                  )
                })}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <label className="text-sm font-medium">External Product Links</label>
                <p className="text-xs text-muted-foreground">
                  Add external links under the Product column in the frontend footer.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setFooterData((prev) => ({
                    ...prev,
                    productLinks: [...prev.productLinks, { label: '', url: '' }],
                  }))
                }
              >
                <Plus className="h-4 w-4" />
                Add Link
              </Button>
            </div>

            {footerData.productLinks.length === 0 ? (
              <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                No external product links added yet.
              </p>
            ) : (
              <div className="space-y-3">
                {footerData.productLinks.map((link, index) => (
                  <div key={index} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[1fr_1.5fr_auto] md:items-end">
                    <div>
                      <label className="text-sm font-medium">Label</label>
                      <Input
                        value={link.label}
                        onChange={(event) =>
                          setFooterData((prev) => ({
                            ...prev,
                            productLinks: prev.productLinks.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, label: event.target.value } : item
                            ),
                          }))
                        }
                        placeholder="External tool"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium">URL</label>
                      <Input
                        value={link.url}
                        onChange={(event) =>
                          setFooterData((prev) => ({
                            ...prev,
                            productLinks: prev.productLinks.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, url: event.target.value } : item
                            ),
                          }))
                        }
                        placeholder="https://example.com"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      onClick={() =>
                        setFooterData((prev) => ({
                          ...prev,
                          productLinks: prev.productLinks.filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      aria-label="Remove product link"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <Button onClick={saveFooter} disabled={savingFooter} className="w-full bg-primary">
          {savingFooter ? 'Saving...' : 'Save Footer Settings'}
        </Button>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="mb-2 text-xl font-semibold">Social Media Links</h2>
          <p className="text-sm text-muted-foreground">Add your social media profile links. Leave empty to hide them.</p>
        </div>

        <div className="space-y-4">
          {Object.entries(footerData.socialLinks).map(([key, value]) => (
            <div key={key}>
              <label className="text-sm font-medium capitalize">{key}</label>
              <Input
                value={value}
                onChange={(e) =>
                  setFooterData((prev) => ({
                    ...prev,
                    socialLinks: { ...prev.socialLinks, [key]: e.target.value },
                  }))
                }
                placeholder={`Your ${key} profile URL`}
              />
            </div>
          ))}
        </div>

        <Button onClick={saveFooter} disabled={savingFooter} className="w-full bg-primary">
          {savingFooter ? 'Saving...' : 'Save Footer Settings'}
        </Button>
      </Card>
    </div>
  )
}
