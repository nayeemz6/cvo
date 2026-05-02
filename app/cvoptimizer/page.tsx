'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { doc, getDoc } from 'firebase/firestore'
import { Crown } from 'lucide-react'

import { AdSlot } from '@/components/ads/ad-slot'
import { CoverLetterWorkspace } from '@/components/cover-letter-workspace'
import { CVBuilderForm } from '@/components/cv-builder-form'
import { FooterDynamic } from '@/components/footer-dynamic'
import { HeaderDynamic } from '@/components/header-dynamic'
import { OptimizeCvWorkspace } from '@/components/optimize-cv-workspace'
import { SiteFAQSection } from '@/components/site-faq-section'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { db } from '@/lib/firebase'
import { DEFAULT_CV_OPTIMIZER_MODE_CONFIG, normalizeCvToolConfig } from '@/lib/cv-templates'
import { usePremium } from '@/lib/premium-context'

type OptimizerMode = 'general' | 'advanced'

function CVOptimizerPageContent() {
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState('optimize')
  const [optimizerMode, setOptimizerMode] = useState<OptimizerMode>('general')
  const [advancedEnabled, setAdvancedEnabled] = useState(DEFAULT_CV_OPTIMIZER_MODE_CONFIG.advancedEnabled)
  const [advancedAccessLevel, setAdvancedAccessLevel] = useState(DEFAULT_CV_OPTIMIZER_MODE_CONFIG.advancedAccessLevel)
  const { isPremiumUser, openPremiumDialog } = usePremium()

  const advancedRequiresPremium = advancedAccessLevel === 'pro'
  const canAccessAdvanced = advancedEnabled && (!advancedRequiresPremium || isPremiumUser)

  useEffect(() => {
    const requestedTab = searchParams.get('tab')
    if (requestedTab === 'build' || requestedTab === 'optimize' || requestedTab === 'cover-letter') {
      setActiveTab(requestedTab)
    }
  }, [searchParams])

  useEffect(() => {
    let active = true

    const loadToolConfig = async () => {
      try {
        const toolsSnap = await getDoc(doc(db, 'site_config', 'cv_tools'))

        if (!active) {
          return
        }

        const config = toolsSnap.exists()
          ? normalizeCvToolConfig(toolsSnap.data())
          : { templates: [], optimizerModes: DEFAULT_CV_OPTIMIZER_MODE_CONFIG }

        setAdvancedEnabled(config.optimizerModes.advancedEnabled)
        setAdvancedAccessLevel(config.optimizerModes.advancedAccessLevel)
      } catch {
        if (active) {
          setAdvancedEnabled(DEFAULT_CV_OPTIMIZER_MODE_CONFIG.advancedEnabled)
          setAdvancedAccessLevel(DEFAULT_CV_OPTIMIZER_MODE_CONFIG.advancedAccessLevel)
        }
      }
    }

    void loadToolConfig()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!advancedEnabled && optimizerMode === 'advanced') {
      setOptimizerMode('general')
      return
    }

    if (advancedEnabled && !canAccessAdvanced && optimizerMode === 'advanced') {
      setOptimizerMode('general')
    }
  }, [advancedEnabled, canAccessAdvanced, optimizerMode])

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
                {advancedEnabled ? (
                  <Card className="border-border/70 bg-background p-5 sm:p-6">
                    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                      <div>
                        <h2 className="font-serif text-2xl font-semibold text-foreground">Choose optimizer mode</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          General mode runs a simplified one-click optimization. Advanced mode keeps the full step-by-step workflow.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <Button
                          type="button"
                          variant={optimizerMode === 'general' ? 'default' : 'outline'}
                          onClick={() => setOptimizerMode('general')}
                        >
                          General mode
                        </Button>
                        <Button
                          type="button"
                          variant={optimizerMode === 'advanced' ? 'default' : 'outline'}
                          onClick={() => {
                            if (!canAccessAdvanced) {
                              openPremiumDialog()
                              return
                            }

                            setOptimizerMode('advanced')
                          }}
                        >
                          {advancedAccessLevel === 'pro' ? <Crown className="mr-2 h-4 w-4" /> : null}
                          Advanced mode
                        </Button>
                      </div>
                    </div>

                    {!canAccessAdvanced ? (
                      <p className="mt-4 text-sm text-muted-foreground">
                        Advanced mode is currently restricted to Pro users.
                      </p>
                    ) : null}
                  </Card>
                ) : null}

                <OptimizeCvWorkspace mode={optimizerMode} />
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
          <SiteFAQSection />
          <FooterDynamic />
        </>
      }
    >
      <CVOptimizerPageContent />
    </Suspense>
  )
}
