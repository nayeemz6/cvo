'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, Target, Lightbulb } from 'lucide-react';

import { HeaderDynamic } from '@/components/header-dynamic';
import { FooterDynamic } from '@/components/footer-dynamic';
import { SiteFAQSection } from '@/components/site-faq-section';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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

export function AboutPageClient() {
  const [content, setContent] = useState<AboutPageInput>(defaultAboutContent);

  useEffect(() => {
    let active = true;
    const fetchAboutContent = async () => {
      try {
        const response = await fetch('/api/public/about-page', { cache: 'no-store' });

        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}.`);
        }

        const data = (await response.json()) as Partial<AboutPageInput>;

        if (active) {
          setContent({
            ...defaultAboutContent,
            ...data,
          });
        }
      } catch (error) {
        console.error('Error fetching about content:', error);
      }
    };

    void fetchAboutContent();

    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="bg-background border-b border-border py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <h1 className="font-serif text-4xl font-bold text-foreground mb-4">{content.title}</h1>
            <p className="text-xl text-muted-foreground max-w-2xl">{content.subtitle}</p>
          </div>
        </section>

        <section className="py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-3 mb-16">
              <Card className="p-8">
                <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                  <Target className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-serif text-xl font-bold text-foreground mb-2">{content.missionTitle}</h3>
                <p className="text-muted-foreground">{content.missionText}</p>
              </Card>

              <Card className="p-8">
                <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                  <Lightbulb className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-serif text-xl font-bold text-foreground mb-2">{content.visionTitle}</h3>
                <p className="text-muted-foreground">{content.visionText}</p>
              </Card>

              <Card className="p-8">
                <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                  <Users className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-serif text-xl font-bold text-foreground mb-2">{content.valuesTitle}</h3>
                <p className="text-muted-foreground">{content.valuesText}</p>
              </Card>
            </div>
          </div>
        </section>

        <section className="py-16 bg-secondary">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-serif text-3xl font-bold text-foreground mb-6">{content.storyTitle}</h2>
            <div className="space-y-4 text-muted-foreground">
              <p>{content.storyParagraphOne}</p>
              <p>{content.storyParagraphTwo}</p>
              <p>{content.storyParagraphThree}</p>
            </div>
          </div>
        </section>

        <section className="py-16 bg-foreground text-white">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <h2 className="font-serif text-3xl font-bold mb-4">{content.ctaTitle}</h2>
            <p className="text-gray-300 mb-8">{content.ctaText}</p>
            <Button size="lg" asChild className="bg-primary hover:bg-primary/90">
              <Link href={content.ctaButtonLink}>{content.ctaButtonText}</Link>
            </Button>
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  );
}

