'use client'

import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { db } from '@/lib/firebase'
import { getErrorMessage } from '@/lib/api-utils'
import { Mail, MapPin, Phone } from 'lucide-react'

const defaultContactContent = {
  title: 'Get in Touch',
  subtitle:
    "Have questions? We'd love to hear from you. Send us a message and we'll respond as soon as possible.",
  formTitle: 'Send us a Message',
  emailLabel: 'Email',
  emailValue: 'support@cvoptimizer.com',
  emailHelpText: "We'll respond within 24 hours",
  showPhone: false,
  phoneLabel: 'Phone',
  phoneValue: '+1 (800) 555-1234',
  phoneHelpText: 'Mon-Fri, 9am-5pm EST',
  locationLabel: 'Location',
  locationValue: 'San Francisco, CA\nUnited States',
}

export function ContactPageClient() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
    companyWebsite: '',
  })
  const [contactContent, setContactContent] = useState(defaultContactContent)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitMessage, setSubmitMessage] = useState('')
  const [submitError, setSubmitError] = useState('')

  useEffect(() => {
    let active = true
    const fetchContactContent = async () => {
      try {
        const contactDoc = await getDoc(doc(db, 'site_config', 'contact'))

        if (active && contactDoc.exists()) {
          setContactContent({
            ...defaultContactContent,
            ...(contactDoc.data() as Partial<typeof defaultContactContent>),
          })
        }
      } catch (error) {
        console.error('Error fetching contact content:', error)
      }
    }

    void fetchContactContent()

    return () => {
      active = false
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setSubmitMessage('')
    setSubmitError('')

    try {
      const response = await fetch('/api/contact/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      })
      const result = await response.json().catch(() => null) as { error?: string; success?: boolean } | null

      if (!response.ok || !result?.success) {
        throw new Error(result?.error || 'Failed to send your message')
      }

      setSubmitMessage("Thanks for reaching out. We've received your message.")
      setFormData({
        name: '',
        email: '',
        subject: '',
        message: '',
        companyWebsite: '',
      })
    } catch (error) {
      setSubmitError(getErrorMessage(error) || 'Failed to send your message')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="bg-background border-b border-border py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <h1 className="font-serif text-4xl font-bold text-foreground mb-4">{contactContent.title}</h1>
            <p className="text-xl text-muted-foreground">{contactContent.subtitle}</p>
          </div>
        </section>

        <section className="py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2">
                <Card className="p-8">
                  <h2 className="font-serif text-2xl font-bold text-foreground mb-6">
                    {contactContent.formTitle}
                  </h2>

                  <form onSubmit={handleSubmit} className="space-y-6">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
                    >
                      <label htmlFor="contact-company-website">Company website</label>
                      <Input
                        id="contact-company-website"
                        name="companyWebsite"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={formData.companyWebsite}
                        onChange={(e) => setFormData({ ...formData, companyWebsite: e.target.value })}
                      />
                    </div>
                    {submitMessage ? (
                      <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm text-foreground">
                        {submitMessage}
                      </div>
                    ) : null}
                    {submitError ? (
                      <div className="rounded-lg border border-destructive bg-red-50 p-4 text-sm text-destructive dark:bg-red-900/20">
                        {submitError}
                      </div>
                    ) : null}
                    <div>
                      <label className="block text-sm font-semibold text-foreground mb-2">Name</label>
                      <Input
                        placeholder="Your name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-foreground mb-2">Email</label>
                      <Input
                        type="email"
                        placeholder="your@email.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-foreground mb-2">Subject</label>
                      <Input
                        placeholder="What is this about?"
                        value={formData.subject}
                        onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-foreground mb-2">Message</label>
                      <Textarea
                        placeholder="Your message..."
                        value={formData.message}
                        onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                        className="min-h-40"
                        required
                      />
                    </div>

                    <Button type="submit" className="w-full" disabled={isSubmitting}>
                      {isSubmitting ? 'Sending...' : 'Send Message'}
                    </Button>
                  </form>
                </Card>
              </div>

              <div className="space-y-6">
                {contactContent.showPhone ? <Card className="p-6">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Mail className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground mb-1">{contactContent.emailLabel}</h3>
                      <a href={`mailto:${contactContent.emailValue}`} className="text-primary hover:text-primary/80">
                        {contactContent.emailValue}
                      </a>
                      <p className="text-xs text-muted-foreground mt-1">{contactContent.emailHelpText}</p>
                    </div>
                  </div>
                </Card> : null}

                <Card className="p-6">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Phone className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground mb-1">{contactContent.phoneLabel}</h3>
                      <a href={`tel:${contactContent.phoneValue}`} className="text-primary hover:text-primary/80">
                        {contactContent.phoneValue}
                      </a>
                      <p className="text-xs text-muted-foreground mt-1">{contactContent.phoneHelpText}</p>
                    </div>
                  </div>
                </Card>

                <Card className="p-6">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <MapPin className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground mb-1">{contactContent.locationLabel}</h3>
                      <p className="text-foreground text-sm whitespace-pre-line">{contactContent.locationValue}</p>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}

