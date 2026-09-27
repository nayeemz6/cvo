import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { handleMarketingForm, marketingLinkPage } from '../lib/marketing-link-page'
import { GET as getOneClick, POST as postOneClick } from '../app/api/marketing/one-click/[token]/route'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('scanner-safe email preference pages', () => {
  it('one-click GET is inert and POST requires the standard explicit body', async () => {
    vi.stubEnv('MARKETING_ONE_CLICK_ENABLED', 'true')
    vi.stubEnv('MAIN_BACKEND_API_URL', 'https://backend.test')
    const fetch = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    expect(getOneClick().status).toBe(200)
    expect(fetch).not.toHaveBeenCalled()
    const token = 'a'.repeat(64)
    const context = { params: Promise.resolve({ token }) }
    expect((await postOneClick(new NextRequest('https://cvoptimizer.com/api/marketing/one-click/' + token, {
      method: 'POST', body: 'scanner=true',
    }), context)).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
    expect((await postOneClick(new NextRequest('https://cvoptimizer.com/api/marketing/one-click/' + token, {
      method: 'POST', body: 'List-Unsubscribe=One-Click',
    }), context)).status).toBe(200)
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('GET only displays an explicit form, with no tracking or token requests', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const action of ['confirm', 'unsubscribe'] as const) {
      const page = marketingLinkPage(action)
      const html = await page.text()
      expect(html).toContain('method="post"')
      expect(html).toContain('history.replaceState')
      expect(html).not.toContain('googletagmanager')
      expect(html).not.toContain('fetch(')
      expect(page.headers.get('referrer-policy')).toBe('no-referrer')
      expect(page.headers.get('cache-control')).toBe('no-store')
      expect(page.headers.get('content-security-policy')).toContain("default-src 'none'")
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects cross-origin requests and invalid tokens without calling the API', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const response = await handleMarketingForm(new NextRequest('https://cvoptimizer.com/email/confirm', {
      method: 'POST', headers: { origin: 'https://other.test' }, body: 'token=' + 'a'.repeat(64),
    }), 'confirm')
    expect(response.status).toBe(403)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends the token only in the POST body, never in the URL', async () => {
    vi.stubEnv('MAIN_BACKEND_API_URL', 'https://backend.test')
    const fetch = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    const token = 'b'.repeat(64)
    const response = await handleMarketingForm(new NextRequest('https://cvoptimizer.com/email/unsubscribe', {
      method: 'POST', headers: { origin: 'https://cvoptimizer.com' }, body: `token=${token}`,
    }), 'unsubscribe')
    expect(response.status).toBe(200)
    expect(fetch.mock.calls[0][0]).toBe('https://backend.test/api/marketing/unsubscribe')
    expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify({ token }))
    expect(await response.text()).not.toContain(token)
  })

  it('handles upstream failure without exposing tokens or errors', async () => {
    vi.stubEnv('MAIN_BACKEND_API_URL', 'https://backend.test')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('private detail')))
    const response = await handleMarketingForm(new NextRequest('https://cvoptimizer.com/email/confirm', {
      method: 'POST', headers: { origin: 'https://cvoptimizer.com' }, body: 'token=' + 'c'.repeat(64),
    }), 'confirm')
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private detail')
  })
})
