// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FooterDynamic } from '@/components/footer-dynamic'

vi.mock('@/components/ads/ad-slot', () => ({ AdSlot: () => null }))
vi.mock('@/components/site-logo', () => ({ SiteLogo: () => null }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the official domain-level link when enabled', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ config: { showPreferredSource: true } }),
  }))
  render(<FooterDynamic />)
  const link = await screen.findByRole('link', { name: /preferred source/i })
  expect(link.getAttribute('href')).toBe('https://www.google.com/preferences/source?q=cvoptimizer.com')
  expect(link.getAttribute('rel')).toBe('noopener noreferrer')
})

it.each([false, undefined])('hides the link for disabled or older settings: %s', async (enabled) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ config: { showPreferredSource: enabled, description: 'Loaded settings' } }),
  }))
  render(<FooterDynamic />)
  await screen.findByText('Loaded settings')
  expect(screen.queryByRole('link', { name: /preferred source/i })).toBeNull()
})
