import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '../app/api/backend/[...path]/route'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('trusted website proxy', () => {
  it('overwrites forged platform and secret headers without changing auth or body', async () => {
    vi.stubEnv('WEB_PROXY_SECRET', 'server-test-secret')
    const upstream = vi.fn().mockResolvedValue(new Response('{"ok":true}'))
    vi.stubGlobal('fetch', upstream)
    const req = new NextRequest('https://cvoptimizer.com/api/backend/api/cv/analyze-job-fit', {
      method: 'POST', body: '{"job_description":"example"}',
      headers: { authorization: 'Bearer test', 'x-cvo-web-secret': 'forged', 'x-client-platform': 'android' },
    })
    const response = await POST(req, { params: Promise.resolve({ path: ['api', 'cv', 'analyze-job-fit'] }) })
    expect(response.status).toBe(200)
    const init = upstream.mock.calls[0][1] as RequestInit
    const headers = new Headers(init.headers)
    expect(headers.get('x-cvo-web-secret')).toBe('server-test-secret')
    expect(headers.get('x-client-platform')).toBe('web')
    expect(headers.get('authorization')).toBe('Bearer test')
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toContain('example')
  })

  it('fails closed when the shared server configuration is missing', async () => {
    vi.stubEnv('WEB_PROXY_SECRET', '')
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const response = await POST(new NextRequest('https://cvoptimizer.com/api/backend/api/cv', { method: 'POST' }),
      { params: Promise.resolve({ path: ['api', 'cv'] }) })
    expect(response.status).toBe(503)
    expect(upstream).not.toHaveBeenCalled()
  })
})
