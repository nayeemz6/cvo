'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'

import { AdSlot } from '@/components/ads/ad-slot'
import { CoverLetterWorkspace } from '@/components/cover-letter-workspace'
import { CVBuilderForm } from '@/components/cv-builder-form'
import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { OptimizeCvWorkspace } from '@/components/optimize-cv-workspace'
import { SiteFAQSection } from '@/components/site-faq-section'
import { ToolRelatedPosts } from '@/components/tool-related-posts'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

function CVOptimizerPageContent() {
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState('optimize')

  useEffect(() => {
    const requestedTab = searchParams.get('tab')
    if (requestedTab === 'build' || requestedTab === 'optimize' || requestedTab === 'cover-letter') {
      setActiveTab(requestedTab)
    }
  }, [searchParams])

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h1 className="mb-2 font-serif text-4xl font-bold text-foreground">CV Optimizer</h1>
            <p className="text-lg text-muted-foreground">
              Optimize an existing CV for a role, or switch to Build CV when you want to create a draft from scratch.
            </p>
          </div>
        </section>

        <section className="border-b border-border bg-muted py-4">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="cvoptimizer-sidebar" />
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <div className="mb-8 overflow-x-auto pb-1">
                <div className="flex justify-center px-1 sm:px-0">
                  <TabsList className="flex h-auto min-w-max flex-nowrap sm:inline-grid sm:min-w-0 sm:grid-cols-3">
                    <TabsTrigger value="optimize">Optimize CV</TabsTrigger>
                    <TabsTrigger value="build">Build a New CV</TabsTrigger>
                    <TabsTrigger value="cover-letter">Cover Letter</TabsTrigger>
                  </TabsList>
                </div>
              </div>

              <TabsContent value="optimize" className="space-y-6">
                <OptimizeCvWorkspace />
              </TabsContent>

              <TabsContent value="build" className="space-y-6">
                <Card className="border-border/70 bg-background p-0">
                  <CVBuilderForm />
                </Card>
              </TabsContent>

              <TabsContent value="cover-letter" className="space-y-6">
                <CoverLetterWorkspace onRequestBuildCv={() => setActiveTab('build')} />
              </TabsContent>
            </Tabs>
          </div>
        </section>

        <section className="border-t border-border bg-muted py-4">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="cvoptimizer-results" />
          </div>
        </section>
      </main>

      <ToolRelatedPosts target="cvOptimizer" />
      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}

export default function CVOptimizerPage() {
  return (
    <Suspense
      fallback={
        <>
          <HeaderDynamic />
          <main className="flex-1">
            <section className="border-b border-border bg-background py-12">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="h-12 w-64 animate-pulse rounded bg-muted" />
                <div className="mt-4 h-6 w-full max-w-3xl animate-pulse rounded bg-muted" />
              </div>
            </section>
            <section className="py-12">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="h-[480px] animate-pulse rounded-3xl border border-border/70 bg-background" />
              </div>
            </section>
          </main>
          <ToolRelatedPosts target="cvOptimizer" />
          <SiteFAQSection />
          <FooterDynamic />
        </>
      }
    >
      <CVOptimizerPageContent />
    </Suspense>
  )
}
