export type SafeIntegrationNode =
  | {
      type: 'script'
      src: string
      async: boolean
      defer: boolean
      crossOrigin?: 'anonymous'
    }
  | {
      type: 'meta'
      name: string
      content: string
    }

const APPROVED_SCRIPT_HOSTS = new Set([
  'googletagmanager.com',
  'www.googletagmanager.com',
  'google-analytics.com',
  'www.google-analytics.com',
  'pagead2.googlesyndication.com',
])

const APPROVED_META_NAMES = new Set([
  'google-site-verification',
  'msvalidate.01',
  'facebook-domain-verification',
  'p:domain_verify',
  'pinterest-site-verification',
])

function readAttributes(input: string) {
  const attributes = new Map<string, string>()
  const pattern = /([:@\w-]+)(?:\s*=\s*(["'])(.*?)\2)?/g

  for (const match of input.matchAll(pattern)) {
    const name = (match[1] || '').toLowerCase()
    if (name) {
      attributes.set(name, match[3] || '')
    }
  }

  return attributes
}

function isApprovedScriptUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && APPROVED_SCRIPT_HOSTS.has(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

export function parseSafeHeadMarkup(markup: string) {
  const nodes: SafeIntegrationNode[] = []
  const errors: string[] = []
  const matchedRanges: Array<[number, number]> = []
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
  const metaPattern = /<meta\b([^>]*)\/?>/gi

  for (const match of markup.matchAll(scriptPattern)) {
    const start = match.index ?? 0
    matchedRanges.push([start, start + match[0].length])
    const attributes = readAttributes(match[1] || '')
    const src = attributes.get('src')?.trim() || ''

    if ((match[2] || '').trim()) {
      errors.push('Inline JavaScript is not allowed. Use a dedicated integration setting.')
      continue
    }

    if (!isApprovedScriptUrl(src)) {
      errors.push('Script URLs must use an approved Google Analytics, Tag Manager, or AdSense host.')
      continue
    }

    nodes.push({
      type: 'script',
      src,
      async: attributes.has('async'),
      defer: attributes.has('defer'),
      crossOrigin: attributes.get('crossorigin') === 'anonymous' ? 'anonymous' : undefined,
    })
  }

  for (const match of markup.matchAll(metaPattern)) {
    const start = match.index ?? 0
    matchedRanges.push([start, start + match[0].length])
    const attributes = readAttributes(match[1] || '')
    const name = attributes.get('name')?.trim().toLowerCase() || ''
    const content = attributes.get('content')?.trim() || ''

    if (!APPROVED_META_NAMES.has(name) || !content) {
      errors.push('Only supported site-verification meta tags are allowed.')
      continue
    }

    nodes.push({ type: 'meta', name, content })
  }

  const unmatched = Array.from(markup)
    .map((character, index) =>
      matchedRanges.some(([start, end]) => index >= start && index < end) ? '' : character
    )
    .join('')
    .trim()

  if (unmatched) {
    errors.push('Unsupported HTML was removed. Only approved external scripts and verification meta tags are accepted.')
  }

  return { nodes, errors: Array.from(new Set(errors)) }
}

export function validateBodyIntegrationMarkup(markup: string) {
  return markup.trim() ? ['Body HTML and inline scripts are disabled for security.'] : []
}
