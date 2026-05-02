'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';

import { AboutPageForm } from '@/components/about-page-form';
import { db } from '@/lib/firebase';
import type { AboutPageInput } from '@/lib/schemas';

const defaultAboutContent: AboutPageInput = {
  title: 'About CVOPTIMIZER',
  subtitle:
    "We're on a mission to help job seekers stand out and land their dream roles with stronger applications and clearer career tools.",
  missionTitle: 'Our Mission',
  missionText:
    'Help job seekers improve their CVs, strengthen ATS compatibility, and apply with more confidence in a competitive market.',
  visionTitle: 'Our Vision',
  visionText:
    'Create a world where qualified candidates are not overlooked because their CVs are unclear, weakly structured, or hard for hiring systems to read.',
  valuesTitle: 'Our Values',
  valuesText:
    'We believe in clarity, practical guidance, and tools that make the job search less stressful and more effective.',
  storyTitle: 'Our Story',
  storyParagraphOne:
    'CVOPTIMIZER was created to solve a simple problem: too many strong candidates were being missed because their CVs were not aligned with modern hiring systems.',
  storyParagraphTwo:
    'We built the platform to give job seekers a better way to prepare, improve, and present themselves with confidence.',
  storyParagraphThree:
    'Today, we continue to refine the experience so more people can move faster, write better applications, and land better opportunities.',
  ctaTitle: 'Join Thousands of Job Seekers',
  ctaText:
    'Start improving your CV today and take the next step toward better job opportunities with more confidence.',
  ctaButtonText: 'Get Started for Free',
  ctaButtonLink: '/cvoptimizer',
};

export default function AdminAboutPage() {
  const [aboutContent, setAboutContent] = useState<AboutPageInput>(defaultAboutContent);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAboutContent = async () => {
      try {
        const aboutDoc = await getDoc(doc(db, 'site_config', 'about'));

        if (aboutDoc.exists()) {
          setAboutContent({
            ...defaultAboutContent,
            ...(aboutDoc.data() as Partial<AboutPageInput>),
          });
        }
      } catch (error) {
        console.error('Error fetching About admin data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAboutContent();
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-4xl font-bold text-foreground">About</h1>
        <p className="mt-2 text-muted-foreground">
          Edit the live About page while keeping its card-based frontend layout.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6">
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">Loading About page content...</div>
        ) : (
          <AboutPageForm initialData={aboutContent} />
        )}
      </div>
    </div>
  );
}
