import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdSlot } from '@/components/ads/ad-slot'
import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { AppDownloadSection } from '@/components/homepage/app-download-section'
import { AtsAnalysisSection } from '@/components/homepage/ats-analysis-section'
import { CTABanner } from '@/components/homepage/cta-banner'
import { FeaturesSection } from '@/components/homepage/features-section'
import { HeroSection } from '@/components/homepage/hero-section'
import { HowItWorks } from '@/components/homepage/how-it-works'
import { LatestBlogs } from '@/components/homepage/latest-blogs'
import { LatestJobs } from '@/components/homepage/latest-jobs'
import { StatsBar } from '@/components/homepage/stats-bar'
import { Testimonials } from '@/components/homepage/testimonials'
import { SiteFAQSection } from '@/components/site-faq-section'
import { isBuiltInPageEnabled } from '@/lib/page-visibility'
import { getHomepageContent, type HomepageConfig } from '@/lib/public-content'
import { getSiteSeoConfig } from '@/lib/seo'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSiteSeoConfig()

  return {
    title: seo.siteTitle,
    description: seo.siteDescription,
    keywords: seo.keywords,
    openGraph: {
      title: seo.socialTitle,
      description: seo.socialDescription,
      type: 'website',
      url: seo.canonicalUrl,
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
    alternates: {
      canonical: seo.canonicalUrl,
    },
  }
}

const defaultConfig: HomepageConfig = {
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
  howItWorks: {
    visible: true,
    heading: 'Get Hired in 3 Simple Steps',
    subheading: 'Our streamlined process gets you interview-ready fast',
    steps: [
      {
        number: '01',
        title: 'Upload Your CV',
        description: 'Upload your existing CV or build one from scratch using our CV builder.',
      },
      {
        number: '02',
        title: 'Optimize with AI',
        description: 'Our AI analyzes your CV against job descriptions and ATS requirements.',
      },
      {
        number: '03',
        title: 'Apply with Confidence',
        description: 'Download your optimized CV and start landing interviews immediately.',
      },
    ],
  },
  testimonials: {
    visible: true,
    heading: 'Trusted by Job Seekers Worldwide',
    subheading: 'See how CVOPTIMIZER has helped thousands land their dream roles.',
    items: [
      {
        id: 'testimonial-1',
        order: 1,
        initials: 'SC',
        name: 'Sarah Chen',
        role: 'Software Engineer',
        review: 'CVOPTIMIZER helped me get past ATS systems. I landed 3 interviews in 2 weeks!',
        rating: 5,
      },
      {
        id: 'testimonial-2',
        order: 2,
        initials: 'MJ',
        name: 'Marcus Johnson',
        role: 'Product Manager',
        review: 'The ATS score feature is a game-changer. I optimized my CV once and it worked everywhere.',
        rating: 5,
      },
      {
        id: 'testimonial-3',
        order: 3,
        initials: 'ER',
        name: 'Elena Rodriguez',
        role: 'Marketing Specialist',
        review: 'I was applying for months with no responses. After using CVOPTIMIZER, I got my dream job!',
        rating: 5,
      },
    ],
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
  appDownload: {
    visible: true,
    heading: 'Download the CVOPTIMIZER app',
    subheading:
      'Take your job search with you. Download the CVOPTIMIZER app to browse jobs, improve your CV, and stay ready wherever you are.',
    playStoreEnabled: true,
    playStoreLink: '',
    appStoreEnabled: false,
    appStoreLink: '',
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
}

export default async function Home() {
  if (!(await isBuiltInPageEnabled('home'))) {
    notFound()
  }

  const { config, blogs, jobs } = await getHomepageContent(defaultConfig)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'CVOPTIMIZER',
    url: process.env.NEXT_PUBLIC_SITE_URL,
    description: 'AI-powered CV optimization and ATS checker',
    potentialAction: {
      '@type': 'SearchAction',
      target: `${process.env.NEXT_PUBLIC_SITE_URL}/jobs?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <HeaderDynamic />

      <main id="main-content">
        {config.hero.visible && <HeroSection data={config.hero} />}
        <AdSlot slotName="homepage-hero-bottom" />

        {config.atsAnalysis.visible && <AtsAnalysisSection data={config.atsAnalysis} />}
        {config.stats.visible && <StatsBar data={config.stats} />}
        {config.features.visible && <FeaturesSection data={config.features} />}

        {config.howItWorks.visible && <HowItWorks data={config.howItWorks} />}
        <AdSlot slotName="homepage-mid" />

        {config.testimonials.visible && <Testimonials data={config.testimonials} />}
        {config.blogs.visible && <LatestBlogs data={config.blogs} blogs={blogs} />}
        {config.jobs.visible && <LatestJobs data={config.jobs} jobs={jobs} />}
        {config.appDownload.visible && <AppDownloadSection data={config.appDownload} />}
        {config.cta.visible && <CTABanner data={config.cta} />}
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}
