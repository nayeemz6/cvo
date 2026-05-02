'use client'

import { useEffect, useState } from 'react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'

const fallbackFaqItems = [
  {
    question: 'How does CVOPTIMIZER help improve my CV?',
    answer:
      'CVOPTIMIZER helps you strengthen your CV content, improve structure, and align your application more closely with the roles you want to target.',
  },
  {
    question: 'Can I check whether my CV is ATS-friendly?',
    answer:
      'Yes. You can use the ATS checker to review compatibility, identify missing keywords, and spot formatting issues that may affect screening.',
  },
  {
    question: 'Do I need to build a new CV from scratch?',
    answer:
      'No. You can either improve an existing CV or create a new one, depending on where you are in your job search.',
  },
  {
    question: 'Can I use the platform for different job applications?',
    answer:
      'Yes. You can tailor your CV for different roles and industries so each application feels more relevant and focused.',
  },
  {
    question: 'Where can I get help if I run into an issue?',
    answer:
      'If you need support, head to the contact page and send a message. You can also use the guidance across the site to find the right tool for your next step.',
  },
]

export function SiteFAQSection() {
  const [faqItems, setFaqItems] = useState<typeof fallbackFaqItems>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchFAQs = async () => {
      try {
        const response = await fetch('/api/public/faqs', { cache: 'no-store' })

        if (!response.ok) {
          throw new Error(`Failed to load FAQs: ${response.status}`)
        }

        const faqData = (await response.json()) as typeof fallbackFaqItems
        setFaqItems(faqData.length > 0 ? faqData : fallbackFaqItems)
      } catch (error) {
        console.error('Error fetching FAQs:', error)
        setFaqItems(fallbackFaqItems)
      } finally {
        setLoading(false)
      }
    }

    void fetchFAQs()
  }, [])

  return (
    <section className="border-t border-border bg-background py-16">
      {!loading && faqItems.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: faqItems.map((item) => ({
                '@type': 'Question',
                name: item.question,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: item.answer,
                },
              })),
            }),
          }}
        />
      )}
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
            FAQ
          </p>
          <h2 className="mt-3 font-serif text-3xl font-bold text-foreground">
            Frequently Asked Questions
          </h2>
          <p className="mt-3 text-muted-foreground">
            Quick answers to the questions visitors usually ask before using the tools, browsing jobs, or contacting the team.
          </p>
        </div>

        {loading ? (
          <div className="rounded-xl border border-border bg-card px-6 py-4">
            <div className="animate-pulse space-y-4">
              {[1, 2, 3].map((item) => (
                <div key={item} className="border-b border-border py-4 last:border-b-0">
                  <div className="h-5 w-2/3 rounded bg-muted" />
                  <div className="mt-3 h-4 w-full rounded bg-muted" />
                  <div className="mt-2 h-4 w-4/5 rounded bg-muted" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Accordion type="single" collapsible className="rounded-xl border border-border bg-card px-6">
            {faqItems.map((item, index) => (
              <AccordionItem key={item.question} value={`item-${index}`}>
                <AccordionTrigger className="py-5 text-base text-foreground hover:no-underline">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm leading-7 text-muted-foreground">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </div>
    </section>
  )
}
