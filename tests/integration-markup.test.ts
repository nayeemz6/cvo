import { describe, expect, it } from 'vitest'

import { parseSafeHeadMarkup, validateBodyIntegrationMarkup } from '../lib/integration-markup'

describe('integration markup allowlist', () => {
  it('accepts approved external scripts and verification metadata', () => {
    const result = parseSafeHeadMarkup(`
      <meta name="google-site-verification" content="verification-token" />
      <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>
    `)

    expect(result.errors).toEqual([])
    expect(result.nodes).toHaveLength(2)
  })

  it('rejects inline scripts and unknown script hosts', () => {
    const result = parseSafeHeadMarkup(`
      <script>alert(document.cookie)</script>
      <script src="https://example.com/tracker.js"></script>
    `)

    expect(result.nodes).toEqual([])
    expect(result.errors).toHaveLength(2)
  })

  it('rejects body markup', () => {
    expect(validateBodyIntegrationMarkup('<script src="https://example.com/a.js"></script>')).toHaveLength(1)
    expect(validateBodyIntegrationMarkup('')).toEqual([])
  })
})
