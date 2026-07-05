import { describe, expect, it } from 'vitest'

import { contactPageSchema } from '../lib/schemas'

const baseContactPage = {
  title: 'Get in Touch',
  subtitle: 'Send our support team a message.',
  formTitle: 'Send a Message',
  emailLabel: 'Email',
  emailValue: 'support@cvoptimizer.com',
  emailHelpText: 'We respond within 24 hours.',
  phoneLabel: '',
  phoneValue: '',
  phoneHelpText: '',
  locationLabel: 'Location',
  locationValue: 'London, United Kingdom',
}

describe('contact page phone visibility', () => {
  it('allows empty phone fields when the phone card is hidden', () => {
    expect(contactPageSchema.safeParse({ ...baseContactPage, showPhone: false }).success).toBe(true)
  })

  it('requires phone content when the phone card is visible', () => {
    expect(contactPageSchema.safeParse({ ...baseContactPage, showPhone: true }).success).toBe(false)
  })
})
