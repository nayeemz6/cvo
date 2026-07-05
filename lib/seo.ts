import { getFirebaseAdminDb } from '@/lib/firebase-admin-server'
import { unstable_cache } from 'next/cache'

export const siteConfig = {
  name: 'CVOPTIMIZER',
  description: 'Land Your Dream Job with AI-Powered CV Optimization',
  url: process.env.NEXT_PUBLIC_SITE_URL || 'https://cvoptimizer.com',
  ogImage: '/og-image.png',
  links: {
    twitter: 'https://twitter.com/cvoptimizer',
    linkedin: 'https://linkedin.com/company/cvoptimizer',
  },
};

export interface SiteSeoConfig {
  siteName: string
  siteTitle: string
  siteDescription: string
  keywords: string[]
  canonicalUrl: string
  socialTitle: string
  socialDescription: string
  socialImage: string
  twitterCard: 'summary' | 'summary_large_image'
}

export const defaultSiteSeoConfig: SiteSeoConfig = {
  siteName: siteConfig.name,
  siteTitle: 'CVOPTIMIZER - AI-Powered CV Optimization & ATS Checker',
  siteDescription:
    'Optimize your CV with AI, beat ATS systems, and land more interviews. Free CV optimizer and ATS checker trusted by job seekers.',
  keywords: ['CV optimizer', 'ATS checker', 'resume optimization', 'job search', 'CV builder'],
  canonicalUrl: siteConfig.url,
  socialTitle: 'CVOPTIMIZER - AI-Powered CV Optimization',
  socialDescription:
    'Optimize your CV, check ATS compatibility, build professional resumes, and create stronger job applications with CVOPTIMIZER.',
  socialImage: siteConfig.ogImage,
  twitterCard: 'summary_large_image',
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => readString(item)).filter(Boolean)
    : readString(value)
      ? readString(value)
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : []
}

function readUrl(value: unknown, fallback: string) {
  const candidate = readString(value)

  if (!candidate) {
    return fallback
  }

  try {
    return new URL(candidate).toString().replace(/\/$/, '')
  } catch {
    return fallback
  }
}

const getCachedSiteSeoConfig = unstable_cache(async (): Promise<SiteSeoConfig> => {
  try {
    const db = getFirebaseAdminDb()
    const snapshot = await db.collection('site_config').doc('seo').get()

    if (!snapshot.exists) {
      return defaultSiteSeoConfig
    }

    const data = snapshot.data() || {}
    const keywords = readStringArray(data.keywords)
    const twitterCard = readString(data.twitterCard)

    return {
      siteName: readString(data.siteName) || defaultSiteSeoConfig.siteName,
      siteTitle: readString(data.siteTitle) || defaultSiteSeoConfig.siteTitle,
      siteDescription: readString(data.siteDescription) || defaultSiteSeoConfig.siteDescription,
      keywords: keywords.length > 0 ? keywords : defaultSiteSeoConfig.keywords,
      canonicalUrl: readUrl(data.canonicalUrl, defaultSiteSeoConfig.canonicalUrl),
      socialTitle: readString(data.socialTitle) || readString(data.siteTitle) || defaultSiteSeoConfig.socialTitle,
      socialDescription:
        readString(data.socialDescription) || readString(data.siteDescription) || defaultSiteSeoConfig.socialDescription,
      socialImage: readString(data.socialImage) || defaultSiteSeoConfig.socialImage,
      twitterCard: twitterCard === 'summary' ? 'summary' : 'summary_large_image',
    }
  } catch (error) {
    console.error('Error loading site SEO config:', error)
    return defaultSiteSeoConfig
  }
}, ['site-seo-config'], { revalidate: 60 })

export async function getSiteSeoConfig(): Promise<SiteSeoConfig> {
  return getCachedSiteSeoConfig()
}

export function generateJsonLd(type: string, data: any) {
  const baseUrl = siteConfig.url;

  switch (type) {
    case 'organization':
      return {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: siteConfig.name,
        description: siteConfig.description,
        url: baseUrl,
        logo: `${baseUrl}/logo.png`,
        sameAs: [siteConfig.links.twitter, siteConfig.links.linkedin],
      };

    case 'jobPosting':
      return {
        '@context': 'https://schema.org',
        '@type': 'JobPosting',
        title: data.title,
        description: data.description,
        datePosted: data.createdAt,
        hiringOrganization: {
          '@type': 'Organization',
          name: data.company,
        },
        jobLocation: {
          '@type': 'Place',
          address: {
            '@type': 'PostalAddress',
            addressLocality: data.location,
          },
        },
        employmentType: data.jobType,
        baseSalary: data.salary
          ? {
              '@type': 'PriceSpecification',
              priceCurrency: 'USD',
              price: data.salary,
            }
          : undefined,
      };

    case 'blogPost':
      return {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: data.title,
        description: data.excerpt,
        image: data.image || `${baseUrl}/og-image.png`,
        datePublished: data.createdAt,
        dateModified: data.updatedAt,
        author: {
          '@type': 'Person',
          name: data.author,
        },
      };

    case 'webPage':
      return {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: data.title,
        description: data.description,
        url: `${baseUrl}${data.path}`,
      };

    default:
      return null;
  }
}

export const metadataConfig = {
  home: {
    title: 'CVOPTIMIZER - Land Your Dream Job with AI-Powered CV Optimization',
    description: 'Optimize your CV for ATS, check compatibility, and discover job opportunities. Trusted by 10,000+ job seekers worldwide.',
  },
  cvoptimizer: {
    title: 'CV Optimizer - AI-Powered Resume Enhancement | CVOPTIMIZER',
    description: 'Optimize your existing CV or build a new one with our AI-powered tools. Improve ATS compatibility and attract more job offers.',
  },
  atsChecker: {
    title: 'ATS Checker - Free Resume ATS Score Analysis | CVOPTIMIZER',
    description: 'Check how ATS-friendly your resume is. Get detailed analysis of matched keywords, missing skills, and actionable recommendations.',
  },
  jobs: {
    title: 'Job Listings - Find Your Dream Job | CVOPTIMIZER',
    description: 'Discover latest job opportunities in tech, finance, healthcare, and more. Filter by location, experience level, and job type.',
  },
  blog: {
    title: 'Career Blog - Tips & Insights | CVOPTIMIZER',
    description: 'Read expert articles about job search, resume writing, interview tips, and career development.',
  },
  about: {
    title: 'About CVOPTIMIZER - Our Mission & Team',
    description: 'Learn about CVOPTIMIZER, our mission to help job seekers succeed, and our expert team behind the platform.',
  },
  contact: {
    title: 'Contact Us - Get in Touch | CVOPTIMIZER',
    description: 'Have questions? Contact our support team. We are here to help you succeed in your job search.',
  },
  privacy: {
    title: 'Privacy Policy | CVOPTIMIZER',
    description: 'Learn how CVOPTIMIZER protects your personal data and privacy.',
  },
  terms: {
    title: 'Terms of Service | CVOPTIMIZER',
    description: 'Review the terms and conditions for using CVOPTIMIZER.',
  },
};
