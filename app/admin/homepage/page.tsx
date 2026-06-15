'use client'

import { useState, useEffect } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Switch } from '@/components/ui/switch'
import { db } from '@/lib/firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { useToast } from '@/hooks/use-toast'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { testimonialSchema, type TestimonialInput } from '@/lib/schemas'
import { Star, Trash2, Edit2 } from 'lucide-react'
import Link from 'next/link'

interface Testimonial extends TestimonialInput {
  id: string
  order: number
}

interface HomepageHeroConfig {
  badge: string
  headline: string
  subheadline: string
  trustLine?: string
  proofPoints?: string[]
  steps?: Array<{
    number: string
    title: string
    description: string
  }>
  primaryBtnText: string
  primaryBtnLink: string
  secondaryBtnText: string
  secondaryBtnLink: string
  visible: boolean
}

interface HomepageStatItem {
  value: string
  label: string
}

interface HomepageFeatureItem {
  icon: string
  title: string
  description: string
  link: string
  linkText: string
}

interface HomepageAtsAnalysisItem {
  icon: string
  title: string
  description: string
}

interface HomepageCtaConfig {
  visible: boolean
  heading: string
  subheading: string
  primaryBtnText: string
  primaryBtnLink: string
  secondaryBtnText: string
  secondaryBtnLink: string
  backgroundColor: string
}

interface HomepageAppDownloadConfig {
  visible: boolean
  heading: string
  subheading: string
  playStoreEnabled: boolean
  playStoreLink: string
  appStoreEnabled: boolean
  appStoreLink: string
}

interface HomepageContentListConfig {
  visible: boolean
  heading: string
  subheading: string
  viewAllText: string
  viewAllLink: string
}

interface HomepageConfig {
  hero: HomepageHeroConfig
  stats: {
    visible: boolean
    items: HomepageStatItem[]
  }
  features: {
    visible: boolean
    heading: string
    subheading: string
    items: HomepageFeatureItem[]
  }
  atsAnalysis: {
    visible: boolean
    heading: string
    buttonText: string
    buttonLink: string
    items: HomepageAtsAnalysisItem[]
  }
  cta: HomepageCtaConfig
  appDownload: HomepageAppDownloadConfig
  blogs: HomepageContentListConfig
  jobs: HomepageContentListConfig
  testimonials: {
    visible: boolean
    heading: string
    subheading: string
    items: Testimonial[]
  }
}

interface TestimonialsManagerProps {
  config: HomepageConfig
  setConfig: React.Dispatch<React.SetStateAction<HomepageConfig>>
  saveSection: (section: keyof HomepageConfig) => Promise<void>
  saving: string | null
}

function mergeHomepageConfig(base: HomepageConfig, incoming?: Partial<HomepageConfig>): HomepageConfig {
  if (!incoming) {
    return base
  }

  return {
    ...base,
    ...incoming,
    hero: { ...base.hero, ...(incoming.hero || {}) },
    stats: {
      ...base.stats,
      ...(incoming.stats || {}),
      items: incoming.stats?.items || base.stats.items,
    },
    features: {
      ...base.features,
      ...(incoming.features || {}),
      items: incoming.features?.items || base.features.items,
    },
    atsAnalysis: {
      ...base.atsAnalysis,
      ...(incoming.atsAnalysis || {}),
      items: incoming.atsAnalysis?.items || base.atsAnalysis.items,
    },
    cta: { ...base.cta, ...(incoming.cta || {}) },
    appDownload: { ...base.appDownload, ...(incoming.appDownload || {}) },
    blogs: { ...base.blogs, ...(incoming.blogs || {}) },
    jobs: { ...base.jobs, ...(incoming.jobs || {}) },
    testimonials: {
      ...base.testimonials,
      ...(incoming.testimonials || {}),
      items: incoming.testimonials?.items || base.testimonials.items,
    },
  }
}

function normalizeHomepageConfig(config: HomepageConfig): HomepageConfig {
  const hero = { ...config.hero }

  if (hero.badge === 'AI-Powered CV Optimization' || hero.badge === 'CVOPTIMIZER') {
    hero.badge = 'AI CV Optimizer'
  }

  if (
    hero.headline === 'Land Your Dream Job with a Perfect CV' ||
    hero.headline === 'Optimize Your CV for the Job You Want'
  ) {
    hero.headline = 'Get a Smart CV Review in 3 Steps'
  }

  if (
    hero.subheadline?.includes('Optimize your CV with AI') ||
    hero.subheadline?.includes('Build a stronger CV, improve your ATS compatibility')
  ) {
    hero.subheadline =
      'Upload your CV, paste a job description, and get an ATS match report with editable AI rewrites you can apply before downloading a polished PDF.'
  }

  if (!hero.trustLine) {
    hero.trustLine = 'Free daily tools - No card required - Private CV analysis'
  }

  if (!Array.isArray(hero.proofPoints) || hero.proofPoints.length === 0) {
    hero.proofPoints = ['ATS match score', 'Keyword gaps', 'Editable AI rewrites', 'PDF export']
  }

  if (!Array.isArray(hero.steps) || hero.steps.length === 0) {
    hero.steps = [
      {
        number: '1',
        title: 'Upload your CV',
        description: 'Choose your current CV or upload a file for a quick review before you apply.',
      },
      {
        number: '2',
        title: 'Get your ATS score',
        description: 'See keyword gaps, match quality, formatting risks, and the strongest areas to improve.',
      },
      {
        number: '3',
        title: 'Improve your CV with confidence',
        description: 'Apply editable AI rewrites, review the final version, and download a polished PDF.',
      },
    ]
  }

  const atsAnalysis = { ...config.atsAnalysis }
  if (
    atsAnalysis.heading === 'How CVOPTIMIZER Analyses Your CV with ATS Checker' ||
    atsAnalysis.items.some((item) => item.title === 'ATS compatibility')
  ) {
    atsAnalysis.heading = 'How CVOPTIMIZER Reviews Your CV Against a Job Description'
    atsAnalysis.items = [
      {
        icon: 'Bot',
        title: 'ATS match score',
        description:
          'See an estimated ATS score and overall match score based on your CV content and the job description you paste.',
      },
      {
        icon: 'Gem',
        title: 'Editable AI rewrites',
        description:
          'Generate grounded rewrite candidates, edit them inline, accept the strongest ones, and apply them to your final CV.',
      },
      {
        icon: 'Puzzle',
        title: 'Keyword gaps',
        description:
          'Compare your CV with the role requirements and identify missing skills, tools, frameworks, and job-specific terms.',
      },
      {
        icon: 'CheckSquare',
        title: 'Parsed CV review',
        description:
          'Review the parsed CV sections, parser confidence, and low-confidence areas before using the generated result.',
      },
      {
        icon: 'ThumbsUp',
        title: 'Evidence-based suggestions',
        description:
          'Get high-priority fixes and quick wins based on matched, partially matched, and missing job requirements.',
      },
      {
        icon: 'PhoneCall',
        title: 'Export-ready CV',
        description:
          'Preview the optimized CV, switch templates, and download a polished PDF when the result looks right.',
      },
    ]
  }

  const stats = { ...config.stats }
  if (stats.items.some((item) => item.label === 'ATS Pass Rate')) {
    stats.items = [
      { value: 'ATS', label: 'Match Analysis' },
      { value: 'AI', label: 'Editable Rewrites' },
      { value: 'PDF', label: 'Export Ready' },
      { value: 'Free', label: 'Daily Tools' },
    ]
  }

  return { ...config, hero, atsAnalysis, stats }
}

function TestimonialsManager({ config, setConfig, saveSection, saving }: TestimonialsManagerProps) {
  const { toast } = useToast()
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [rating, setRating] = useState(5)

  // Guard clause for undefined config
  if (!config) {
    return null
  }

  const form = useForm<TestimonialInput>({
    resolver: zodResolver(testimonialSchema),
    defaultValues: {
      initials: '',
      name: '',
      role: '',
      review: '',
      rating: 5,
    },
  })

  const testimonials = (config?.testimonials?.items || []) as Testimonial[]

  const onSubmit = async (data: TestimonialInput) => {
    const items = [...testimonials]
    
    if (editingId) {
      const index = items.findIndex(t => t.id === editingId)
      if (index >= 0) {
        items[index] = { ...items[index], ...data }
      }
    } else {
      items.push({
        ...data,
        id: crypto.randomUUID(),
        order: items.length,
      })
    }

    setConfig((prev) => ({
      ...prev,
      testimonials: { ...prev.testimonials, items },
    }))

    try {
      await setDoc(doc(db, 'site_config', 'homepage'), {
        testimonials: { ...config.testimonials, items },
      }, { merge: true })

      toast({
        title: 'Success',
        description: editingId ? 'Testimonial updated' : 'Testimonial added',
      })

      form.reset()
      setIsAddOpen(false)
      setEditingId(null)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to save testimonial',
        variant: 'destructive',
      })
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    
    const items = testimonials.filter(t => t.id !== deleteId)
    setConfig((prev) => ({
      ...prev,
      testimonials: { ...prev.testimonials, items },
    }))

    try {
      await setDoc(doc(db, 'site_config', 'homepage'), {
        testimonials: { ...config.testimonials, items },
      }, { merge: true })

      toast({
        title: 'Success',
        description: 'Testimonial deleted',
      })
      setDeleteId(null)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to delete',
        variant: 'destructive',
      })
    }
  }

  const handleEdit = (testimonial: Testimonial) => {
    form.reset({
      initials: testimonial.initials,
      name: testimonial.name,
      role: testimonial.role,
      review: testimonial.review,
      rating: testimonial.rating,
    })
    setRating(testimonial.rating)
    setEditingId(testimonial.id)
    setIsAddOpen(true)
  }

  return (
    <>
      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold font-serif">Testimonials</h2>
            <p className="text-sm text-muted-foreground">Add, edit, delete and manage testimonials in the carousel</p>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.testimonials?.visible}
              onChange={(e) => setConfig((prev) => ({
                ...prev,
                testimonials: { ...prev.testimonials, visible: e.target.checked },
              }))}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4 mb-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold mb-1">Section Heading</label>
              <Input
                value={config.testimonials?.heading || ''}
                onChange={(e) => setConfig((prev) => ({
                  ...prev,
                  testimonials: { ...prev.testimonials, heading: e.target.value },
                }))}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Section Subheading</label>
              <Input
                value={config.testimonials?.subheading || ''}
                onChange={(e) => setConfig((prev) => ({
                  ...prev,
                  testimonials: { ...prev.testimonials, subheading: e.target.value },
                }))}
              />
            </div>
          </div>

          <Button
            className="bg-primary text-white"
            onClick={() => saveSection('testimonials')}
            disabled={saving === 'testimonials'}
          >
            {saving === 'testimonials' ? 'Saving...' : 'Save Headers'}
          </Button>
        </div>

        <div className="border-t pt-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-semibold">Testimonials List</h3>
            <Button
              size="sm"
              className="bg-primary"
              onClick={() => {
                form.reset()
                setEditingId(null)
                setIsAddOpen(true)
              }}
            >
              + Add Testimonial
            </Button>
          </div>

          {testimonials.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>No testimonials yet</p>
              <p className="text-sm">Click "+ Add Testimonial" to add your first one</p>
            </div>
          ) : (
            <div className="space-y-3">
              {testimonials.map((testimonial) => (
                <div key={testimonial.id} className="flex flex-col gap-3 rounded-lg bg-secondary p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <div className="w-10 h-10 rounded-full bg-primary text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                      {testimonial.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold truncate">{testimonial.name}</p>
                        <div className="flex gap-0.5">
                          {Array.from({ length: testimonial.rating }).map((_, i) => (
                            <Star key={i} className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">{testimonial.role}</p>
                      <p className="text-sm text-foreground truncate">{testimonial.review.substring(0, 60)}...</p>
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 gap-1 self-end sm:self-auto">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleEdit(testimonial)}
                    >
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => setDeleteId(testimonial.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Add/Edit Drawer */}
      <Sheet open={isAddOpen} onOpenChange={setIsAddOpen}>
      <SheetContent className="w-full max-w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{editingId ? 'Edit Testimonial' : 'Add New Testimonial'}</SheetTitle>
            <SheetDescription>
              {editingId
                ? 'Update testimonial content, author details, and display settings.'
                : 'Create a new testimonial for the homepage social proof section.'}
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-6">
            <div>
              <label className="block text-sm font-semibold mb-1">Initials *</label>
              <Input
                {...form.register('initials')}
                maxLength={2}
                placeholder="e.g., SC"
              />
              {form.formState.errors.initials && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.initials.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">Full Name *</label>
              <Input
                {...form.register('name')}
                placeholder="Sarah Chen"
              />
              {form.formState.errors.name && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">Job Title *</label>
              <Input
                {...form.register('role')}
                placeholder="Software Engineer"
              />
              {form.formState.errors.role && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.role.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">Review Text *</label>
              <Textarea
                {...form.register('review')}
                rows={4}
                placeholder="Share your experience..."
              />
              {form.formState.errors.review && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.review.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold mb-2">Star Rating *</label>
              <div className="flex gap-1">
                {Array.from({ length: 5 }).map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setRating(i + 1)
                      form.setValue('rating', i + 1)
                    }}
                  >
                    <Star
                      className={`w-6 h-6 cursor-pointer transition-colors ${
                        i < rating
                          ? 'fill-yellow-400 text-yellow-400'
                          : 'text-muted-foreground hover:text-gray-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddOpen(false)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-primary"
              >
                {editingId ? 'Save Changes' : 'Add Testimonial'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Testimonial</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this testimonial? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex gap-3">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={handleDelete}
            >
              Delete
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const defaultHomepageConfig: HomepageConfig = {
  hero: {
    badge: 'AI CV Optimizer',
    headline: 'Get a Smart CV Review in 3 Steps',
    subheadline:
      'Upload your CV, paste a job description, and get an ATS match report with editable AI rewrites you can apply before downloading a polished PDF.',
    trustLine: 'Free daily tools - No card required - Private CV analysis',
    proofPoints: ['ATS match score', 'Keyword gaps', 'Editable AI rewrites', 'PDF export'],
    steps: [
      {
        number: '1',
        title: 'Upload your CV',
        description: 'Choose your current CV or upload a file for a quick review before you apply.',
      },
      {
        number: '2',
        title: 'Get your ATS score',
        description: 'See keyword gaps, match quality, formatting risks, and the strongest areas to improve.',
      },
      {
        number: '3',
        title: 'Improve your CV with confidence',
        description: 'Apply editable AI rewrites, review the final version, and download a polished PDF.',
      },
    ],
    primaryBtnText: 'Optimize My CV Free',
    primaryBtnLink: '/cvoptimizer',
    secondaryBtnText: 'Check ATS Score',
    secondaryBtnLink: '/ats-checker',
    visible: true,
  },
  stats: {
    visible: true,
    items: [
      { value: 'ATS', label: 'Match Analysis' },
      { value: 'AI', label: 'Editable Rewrites' },
      { value: 'PDF', label: 'Export Ready' },
      { value: 'Free', label: 'Daily Tools' },
    ],
  },
  features: {
    visible: true,
    heading: 'Everything You Need to Land the Job',
    subheading: 'Powerful tools built for modern job seekers',
    items: [
      {
        icon: 'FileText',
        title: 'CV Optimizer',
        description: 'Upload your CV and let AI optimize it for any job description instantly.',
        link: '/cvoptimizer',
        linkText: 'Optimize Now',
      },
      {
        icon: 'CheckCircle',
        title: 'ATS Checker',
        description: 'Check your CV against ATS systems and fix issues before applying.',
        link: '/ats-checker',
        linkText: 'Check Score',
      },
      {
        icon: 'Briefcase',
        title: 'Job Board',
        description: 'Browse thousands of jobs and apply directly from one place.',
        link: '/jobs',
        linkText: 'Browse Jobs',
      },
    ],
  },
  atsAnalysis: {
    visible: true,
    heading: 'How CVOPTIMIZER Reviews Your CV Against a Job Description',
    buttonText: 'Try our CV checker',
    buttonLink: '/ats-checker',
    items: [
      {
        icon: 'Bot',
        title: 'ATS match score',
        description:
          'See an estimated ATS score and overall match score based on your CV content and the job description you paste.',
      },
      {
        icon: 'Gem',
        title: 'Editable AI rewrites',
        description:
          'Generate grounded rewrite candidates, edit them inline, accept the strongest ones, and apply them to your final CV.',
      },
      {
        icon: 'Puzzle',
        title: 'Keyword gaps',
        description:
          'Compare your CV with the role requirements and identify missing skills, tools, frameworks, and job-specific terms.',
      },
      {
        icon: 'CheckSquare',
        title: 'Parsed CV review',
        description:
          'Review the parsed CV sections, parser confidence, and low-confidence areas before using the generated result.',
      },
      {
        icon: 'ThumbsUp',
        title: 'Evidence-based suggestions',
        description:
          'Get high-priority fixes and quick wins based on matched, partially matched, and missing job requirements.',
      },
      {
        icon: 'PhoneCall',
        title: 'Export-ready CV',
        description:
          'Preview the optimized CV, switch templates, and download a polished PDF when the result looks right.',
      },
    ],
  },
  cta: {
    visible: true,
    heading: 'Ready to Land Your Dream Job?',
    subheading: 'Join thousands of job seekers who optimized their CV and got hired faster.',
    primaryBtnText: 'Optimize My CV Free',
    primaryBtnLink: '/cvoptimizer',
    secondaryBtnText: 'Check ATS Score',
    secondaryBtnLink: '/ats-checker',
    backgroundColor: 'green',
  },
  appDownload: {
    visible: true,
    heading: 'Download the CVOPTIMIZER app',
    subheading: 'Take your job search with you and keep your CV tools close at hand.',
    playStoreEnabled: true,
    playStoreLink: '',
    appStoreEnabled: false,
    appStoreLink: '',
  },
  blogs: {
    visible: true,
    heading: 'Latest Insights',
    subheading: 'Stay updated with career tips and CV optimization guides.',
    viewAllText: 'View All Articles',
    viewAllLink: '/blog',
  },
  jobs: {
    visible: true,
    heading: 'Explore Opportunities',
    subheading: 'Find your next role from our latest job listings.',
    viewAllText: 'Browse All Jobs',
    viewAllLink: '/jobs',
  },
  testimonials: {
    visible: true,
    heading: 'Trusted by Job Seekers Worldwide',
    subheading: 'See how CVOPTIMIZER has helped thousands land their dream roles.',
    items: [],
  },
}

export default function AdminHomepage() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [config, setConfig] = useState<HomepageConfig>(defaultHomepageConfig)

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'site_config', 'homepage'))
        if (docSnap.exists()) {
          setConfig((prev) => normalizeHomepageConfig(mergeHomepageConfig(prev, docSnap.data() as Partial<HomepageConfig>)))
        }
      } catch (error) {
        console.error('Error fetching homepage config:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchConfig()
  }, [])

  const saveSection = async (section: keyof HomepageConfig) => {
    setSaving(section)
    try {
      await setDoc(
        doc(db, 'site_config', 'homepage'),
        {
          [section]: config[section],
        },
        { merge: true }
      )
      toast({
        title: 'Saved',
        description: `${section} section updated successfully`,
      })
    } catch (error) {
      console.error(`Error saving ${section}:`, error)
      toast({
        title: 'Error',
        description: 'Failed to save changes',
        variant: 'destructive',
      })
    } finally {
      setSaving(null)
    }
  }

  const updateNestedField = <
    S extends keyof HomepageConfig,
    F extends keyof HomepageConfig[S]
  >(
    section: S,
    field: F,
    value: HomepageConfig[S][F]
  ) => {
    setConfig((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value,
      },
    }))
  }

  const updateArrayItem = <
    S extends 'stats' | 'features' | 'atsAnalysis',
    I extends HomepageConfig[S]['items'][number],
    F extends keyof I
  >(
    section: S,
    index: number,
    field: F,
    value: I[F]
  ) => {
    setConfig((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        items: prev[section].items.map((item, i) =>
          i === index ? { ...item, [field]: value } : item
        ),
      },
    }))
  }

  const updateHeroProofPoint = (index: number, value: string) => {
    setConfig((prev) => {
      const proofPoints = [...(prev.hero.proofPoints || [])]
      proofPoints[index] = value

      return {
        ...prev,
        hero: {
          ...prev.hero,
          proofPoints,
        },
      }
    })
  }

  const updateHeroStep = (
    index: number,
    field: 'number' | 'title' | 'description',
    value: string
  ) => {
    setConfig((prev) => {
      const steps = [...(prev.hero.steps || [])]
      const currentStep = steps[index] || {
        number: String(index + 1),
        title: '',
        description: '',
      }

      steps[index] = {
        ...currentStep,
        [field]: value,
      }

      return {
        ...prev,
        hero: {
          ...prev.hero,
          steps,
        },
      }
    })
  }

  if (loading) {
    return <div className="mx-auto max-w-5xl p-4 sm:p-8">Loading...</div>
  }

  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-8 overflow-x-hidden">
      <div>
        <h1 className="mb-2 break-words text-3xl font-bold font-serif">Homepage Editor</h1>
        <p className="text-muted-foreground">Control every section of your homepage</p>
      </div>

      {/* HERO SECTION */}
      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-serif">Hero Section</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.hero.visible}
              onChange={(e) => updateNestedField('hero', 'visible', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold mb-1">Badge Text</label>
            <Input
              value={config.hero.badge}
              onChange={(e) => updateNestedField('hero', 'badge', e.target.value)}
              placeholder="e.g., AI-Powered CV Optimization"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Headline</label>
            <Input
              value={config.hero.headline}
              onChange={(e) => updateNestedField('hero', 'headline', e.target.value)}
              placeholder="Main headline"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Subheadline</label>
            <textarea
              value={config.hero.subheadline}
              onChange={(e) => updateNestedField('hero', 'subheadline', e.target.value)}
              rows={3}
              placeholder="Secondary headline"
              className="w-full px-3 py-2 border border-border rounded-lg"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Trust Line</label>
            <Input
              value={config.hero.trustLine || ''}
              onChange={(e) => updateNestedField('hero', 'trustLine', e.target.value)}
              placeholder="e.g., Free daily tools - No card required - Private CV analysis"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-2">Proof Chips</label>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {Array.from({ length: 4 }, (_, idx) => config.hero.proofPoints?.[idx] || '').map((point, idx) => (
                <Input
                  key={idx}
                  value={point}
                  onChange={(e) => updateHeroProofPoint(idx, e.target.value)}
                  placeholder={`Proof chip ${idx + 1}`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold mb-2">Hero Steps</label>
            <div className="space-y-3">
              {Array.from({ length: 3 }, (_, idx) => config.hero.steps?.[idx] || {
                number: String(idx + 1),
                title: '',
                description: '',
              }).map((step, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-3 rounded-lg bg-secondary p-4 md:grid-cols-[88px_1fr]">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Number</label>
                    <Input
                      value={step.number}
                      onChange={(e) => updateHeroStep(idx, 'number', e.target.value)}
                      placeholder={`${idx + 1}`}
                    />
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Step Title</label>
                      <Input
                        value={step.title}
                        onChange={(e) => updateHeroStep(idx, 'title', e.target.value)}
                        placeholder={`Step ${idx + 1} title`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Step Description</label>
                      <Textarea
                        value={step.description}
                        onChange={(e) => updateHeroStep(idx, 'description', e.target.value)}
                        rows={2}
                        placeholder={`Step ${idx + 1} description`}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold mb-1">Primary Button Text</label>
              <Input
                value={config.hero.primaryBtnText}
                onChange={(e) => updateNestedField('hero', 'primaryBtnText', e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Primary Button Link</label>
              <Input
                value={config.hero.primaryBtnLink}
                onChange={(e) => updateNestedField('hero', 'primaryBtnLink', e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold mb-1">Secondary Button Text</label>
              <Input
                value={config.hero.secondaryBtnText}
                onChange={(e) => updateNestedField('hero', 'secondaryBtnText', e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Secondary Button Link</label>
              <Input
                value={config.hero.secondaryBtnLink}
                onChange={(e) => updateNestedField('hero', 'secondaryBtnLink', e.target.value)}
              />
            </div>
          </div>
        </div>

        <Button
          className="mt-6"
          onClick={() => saveSection('hero')}
          disabled={saving === 'hero'}
        >
          {saving === 'hero' ? 'Saving...' : 'Save Hero Section'}
        </Button>
      </Card>

      {/* STATS SECTION */}
      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-serif">Stats Bar</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.stats.visible}
              onChange={(e) => updateNestedField('stats', 'visible', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4">
          {config.stats.items.map((stat, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-4 rounded-lg bg-secondary p-4 md:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold mb-1">Value</label>
                <Input
                  value={stat.value}
                  onChange={(e) => updateArrayItem('stats', idx, 'value', e.target.value)}
                  placeholder="e.g., 10,000+"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">Label</label>
                <Input
                  value={stat.label}
                  onChange={(e) => updateArrayItem('stats', idx, 'label', e.target.value)}
                  placeholder="e.g., CVs Optimized"
                />
              </div>
            </div>
          ))}
        </div>

        <Button
          className="mt-6"
          onClick={() => saveSection('stats')}
          disabled={saving === 'stats'}
        >
          {saving === 'stats' ? 'Saving...' : 'Save Stats Section'}
        </Button>
      </Card>

      {/* FEATURES SECTION */}
      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-serif">Features Section</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.features.visible}
              onChange={(e) => updateNestedField('features', 'visible', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4 mb-6">
          <div>
            <label className="block text-sm font-semibold mb-1">Section Heading</label>
            <Input
              value={config.features.heading}
              onChange={(e) => updateNestedField('features', 'heading', e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Section Subheading</label>
            <Input
              value={config.features.subheading}
              onChange={(e) => updateNestedField('features', 'subheading', e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-4">
          {config.features.items.map((feature, idx) => (
            <div key={idx} className="p-4 bg-secondary rounded-lg space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="block text-sm font-semibold mb-1">Icon</label>
                  <Input
                    value={feature.icon}
                    onChange={(e) => updateArrayItem('features', idx, 'icon', e.target.value)}
                    placeholder="e.g., FileText"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Title</label>
                  <Input
                    value={feature.title}
                    onChange={(e) => updateArrayItem('features', idx, 'title', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">Description</label>
                <textarea
                  value={feature.description}
                  onChange={(e) => updateArrayItem('features', idx, 'description', e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 border border-border rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="block text-sm font-semibold mb-1">Link</label>
                  <Input
                    value={feature.link}
                    onChange={(e) => updateArrayItem('features', idx, 'link', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Link Text</label>
                  <Input
                    value={feature.linkText}
                    onChange={(e) => updateArrayItem('features', idx, 'linkText', e.target.value)}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <Button
          className="mt-6"
          onClick={() => saveSection('features')}
          disabled={saving === 'features'}
        >
          {saving === 'features' ? 'Saving...' : 'Save Features Section'}
        </Button>
      </Card>

      {/* ATS ANALYSIS SECTION */}
      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-serif">ATS Analysis Section</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.atsAnalysis.visible}
              onChange={(e) => updateNestedField('atsAnalysis', 'visible', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold mb-1">Heading</label>
            <Input
              value={config.atsAnalysis.heading}
              onChange={(e) => updateNestedField('atsAnalysis', 'heading', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold mb-1">Button Text</label>
              <Input
                value={config.atsAnalysis.buttonText}
                onChange={(e) => updateNestedField('atsAnalysis', 'buttonText', e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Button Link</label>
              <Input
                value={config.atsAnalysis.buttonLink}
                onChange={(e) => updateNestedField('atsAnalysis', 'buttonLink', e.target.value)}
              />
            </div>
          </div>

          {config.atsAnalysis.items.map((item, idx) => (
            <div key={idx} className="space-y-3 rounded-lg bg-secondary p-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_1fr]">
                <div>
                  <label className="block text-sm font-semibold mb-1">Icon</label>
                  <Input
                    value={item.icon}
                    onChange={(e) => updateArrayItem('atsAnalysis', idx, 'icon', e.target.value)}
                    placeholder="Bot, Gem, Puzzle, CheckSquare, ThumbsUp, PhoneCall"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Title</label>
                  <Input
                    value={item.title}
                    onChange={(e) => updateArrayItem('atsAnalysis', idx, 'title', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">Description</label>
                <Textarea
                  value={item.description}
                  onChange={(e) => updateArrayItem('atsAnalysis', idx, 'description', e.target.value)}
                  rows={3}
                />
              </div>
            </div>
          ))}
        </div>

        <Button
          className="mt-6"
          onClick={() => saveSection('atsAnalysis')}
          disabled={saving === 'atsAnalysis'}
        >
          {saving === 'atsAnalysis' ? 'Saving...' : 'Save ATS Analysis Section'}
        </Button>
      </Card>

      {/* CTA SECTION */}
      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-serif">CTA Banner</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.cta.visible}
              onChange={(e) => updateNestedField('cta', 'visible', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold mb-1">Heading</label>
            <Input
              value={config.cta.heading}
              onChange={(e) => updateNestedField('cta', 'heading', e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Subheading</label>
            <textarea
              value={config.cta.subheading}
              onChange={(e) => updateNestedField('cta', 'subheading', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 border border-border rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold mb-1">Primary Button Text</label>
              <Input
                value={config.cta.primaryBtnText}
                onChange={(e) => updateNestedField('cta', 'primaryBtnText', e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Primary Button Link</label>
              <Input
                value={config.cta.primaryBtnLink}
                onChange={(e) => updateNestedField('cta', 'primaryBtnLink', e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold mb-1">Secondary Button Text</label>
              <Input
                value={config.cta.secondaryBtnText}
                onChange={(e) => updateNestedField('cta', 'secondaryBtnText', e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Secondary Button Link</label>
              <Input
                value={config.cta.secondaryBtnLink}
                onChange={(e) => updateNestedField('cta', 'secondaryBtnLink', e.target.value)}
              />
            </div>
          </div>
        </div>

        <Button
          className="mt-6"
          onClick={() => saveSection('cta')}
          disabled={saving === 'cta'}
        >
          {saving === 'cta' ? 'Saving...' : 'Save CTA Banner'}
        </Button>
      </Card>

      <Card className="min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-serif">App Download Section</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={config.appDownload.visible}
              onChange={(e) => updateNestedField('appDownload', 'visible', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm">Visible</span>
          </label>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold mb-1">Heading</label>
            <Input
              value={config.appDownload.heading}
              onChange={(e) => updateNestedField('appDownload', 'heading', e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Subheading</label>
            <Textarea
              value={config.appDownload.subheading}
              onChange={(e) => updateNestedField('appDownload', 'subheading', e.target.value)}
              rows={3}
            />
          </div>

          <div className="rounded-lg border border-border p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold">Google Play</h3>
                <p className="text-sm text-muted-foreground">Show or hide the Play Store button.</p>
              </div>
              <Switch
                checked={config.appDownload.playStoreEnabled}
                onCheckedChange={(checked) => updateNestedField('appDownload', 'playStoreEnabled', checked)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Play Store Link</label>
              <Input
                value={config.appDownload.playStoreLink}
                onChange={(e) => updateNestedField('appDownload', 'playStoreLink', e.target.value)}
                placeholder="https://play.google.com/store/apps/details?id=your.app"
              />
            </div>
          </div>

          <div className="rounded-lg border border-border p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold">App Store</h3>
                <p className="text-sm text-muted-foreground">Show or hide the App Store button.</p>
              </div>
              <Switch
                checked={config.appDownload.appStoreEnabled}
                onCheckedChange={(checked) => updateNestedField('appDownload', 'appStoreEnabled', checked)}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">App Store Link</label>
              <Input
                value={config.appDownload.appStoreLink}
                onChange={(e) => updateNestedField('appDownload', 'appStoreLink', e.target.value)}
                placeholder="https://apps.apple.com/app/id123456789"
              />
            </div>
          </div>
        </div>

        <Button
          className="mt-6"
          onClick={() => saveSection('appDownload')}
          disabled={saving === 'appDownload'}
        >
          {saving === 'appDownload' ? 'Saving...' : 'Save App Download Section'}
        </Button>
      </Card>

      {/* TESTIMONIALS SECTION */}
      <TestimonialsManager 
        config={config} 
        setConfig={setConfig} 
        saveSection={saveSection} 
        saving={saving}
      />

      {/* MANAGED SECTIONS */}
      <Card className="min-w-0 overflow-hidden border-blue-200 bg-blue-50 p-4 sm:p-6">
        <div className="mb-4">
          <h3 className="font-serif text-xl font-bold">Managed Sections</h3>
          <p className="text-sm text-muted-foreground">
            Control the homepage sections that pull content automatically from blogs and jobs.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-4 rounded-lg border border-blue-200 bg-background p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="font-semibold">Blog Posts</h4>
                <p className="text-sm text-muted-foreground">
                  Shows the latest blog posts from Firebase.
                </p>
              </div>
              <Switch
                checked={config.blogs.visible}
                onCheckedChange={(checked) => updateNestedField('blogs', 'visible', checked)}
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-sm font-semibold">Section Heading</label>
                <Input
                  value={config.blogs.heading}
                  onChange={(event) => updateNestedField('blogs', 'heading', event.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Section Subheading</label>
                <Textarea
                  value={config.blogs.subheading}
                  onChange={(event) => updateNestedField('blogs', 'subheading', event.target.value)}
                  rows={2}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold">Button Text</label>
                  <Input
                    value={config.blogs.viewAllText}
                    onChange={(event) => updateNestedField('blogs', 'viewAllText', event.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Button Link</label>
                  <Input
                    value={config.blogs.viewAllLink}
                    onChange={(event) => updateNestedField('blogs', 'viewAllLink', event.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => saveSection('blogs')}
                disabled={saving === 'blogs'}
                size="sm"
              >
                {saving === 'blogs' ? 'Saving...' : 'Save Blog Section'}
              </Button>
              <Button variant="outline" asChild size="sm">
                <Link href="/admin/blogs">Manage Blogs</Link>
              </Button>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border border-blue-200 bg-background p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="font-semibold">Job Listings</h4>
                <p className="text-sm text-muted-foreground">
                  Shows the latest published jobs from Firebase.
                </p>
              </div>
              <Switch
                checked={config.jobs.visible}
                onCheckedChange={(checked) => updateNestedField('jobs', 'visible', checked)}
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-sm font-semibold">Section Heading</label>
                <Input
                  value={config.jobs.heading}
                  onChange={(event) => updateNestedField('jobs', 'heading', event.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold">Section Subheading</label>
                <Textarea
                  value={config.jobs.subheading}
                  onChange={(event) => updateNestedField('jobs', 'subheading', event.target.value)}
                  rows={2}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold">Button Text</label>
                  <Input
                    value={config.jobs.viewAllText}
                    onChange={(event) => updateNestedField('jobs', 'viewAllText', event.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-semibold">Button Link</label>
                  <Input
                    value={config.jobs.viewAllLink}
                    onChange={(event) => updateNestedField('jobs', 'viewAllLink', event.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => saveSection('jobs')}
                disabled={saving === 'jobs'}
                size="sm"
              >
                {saving === 'jobs' ? 'Saving...' : 'Save Job Section'}
              </Button>
              <Button variant="outline" asChild size="sm">
                <Link href="/admin/jobs">Manage Jobs</Link>
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
