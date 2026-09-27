import { randomBytes } from 'node:crypto'
import type { NextRequest } from 'next/server'

type Action = 'confirm' | 'unsubscribe'

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, value => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[value]!)
}

export function marketingLinkPage(action: Action, message = '', status = 200, complete = false) {
  const nonce = randomBytes(24).toString('base64')
  const title = action === 'confirm' ? 'Confirm your email subscription' : 'Unsubscribe from marketing emails'
  const content = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${title} | CVOPTIMIZER</title><style nonce="${nonce}">*{box-sizing:border-box}body{margin:0;background:#fafbf9;color:#142017;font-family:system-ui,sans-serif;line-height:1.6}main{max-width:640px;margin:48px auto;padding:24px}h1{font-family:Georgia,serif;font-size:28px;line-height:1.25}a{color:#087b3b}button{background:#087b3b;color:white;border:0;border-radius:6px;padding:12px 20px;font:inherit;cursor:pointer}button:disabled{opacity:.55;cursor:default}button:focus-visible,a:focus-visible{outline:3px solid #217ed2;outline-offset:4px}.brand{font-weight:700}p{overflow-wrap:anywhere}#message{font-weight:600}</style></head><body><main><a class="brand" href="/">CVOPTIMIZER</a><h1>${title}</h1><p>${action === 'confirm' ? 'Receive CV tips, product updates and offers approximately once a week. Confirming here is separate from verifying your account email.' : 'Stop CV tips, product updates and offers. Essential account and billing emails will not change. No login is required.'}</p><p id="message" role="status">${escapeHtml(message)}</p>${complete ? '<p><a href="/profile">Open Email Preferences</a></p>' : `<form method="post" action="/email/${action}"><input type="hidden" name="token" id="token"><button id="submit" type="submit" disabled>${action === 'confirm' ? 'Confirm subscription' : 'Unsubscribe'}</button></form><noscript><p>Enable JavaScript to use this secure email link, or manage Email Preferences in your account.</p></noscript><script nonce="${nonce}">const token=new URLSearchParams(location.hash.slice(1)).get('token');history.replaceState(null,'',location.pathname);if(token&&/^[a-f0-9]{64}$/.test(token)){document.getElementById('token').value=token;document.getElementById('submit').disabled=false;}else if(!document.getElementById('message').textContent){document.getElementById('message').textContent='Open the link from your email. To request a fresh confirmation, visit Email Preferences in your profile.';}document.querySelector('form').addEventListener('submit',()=>{document.getElementById('submit').disabled=true;});</script>`}<p><a href="/privacy">Privacy Policy</a></p></main></body></html>`
  return new Response(content, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    'X-Content-Type-Options': 'nosniff',
  } })
}

export async function submitMarketingToken(action: Action, token: string) {
  const base = process.env.MAIN_BACKEND_API_URL || process.env.NEXT_PUBLIC_MAIN_API_URL
  if (!base) return false
  const response = await fetch(`${base.replace(/\/$/, '')}/api/marketing/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }), cache: 'no-store', signal: AbortSignal.timeout(15000),
  })
  return response.ok
}

export async function handleMarketingForm(request: NextRequest, action: Action) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return marketingLinkPage(action, 'Please use the form on this page.', 403)
  try {
    const text = await request.text()
    if (text.length > 512) return marketingLinkPage(action, 'Invalid request.', 400)
    const token = new URLSearchParams(text).get('token') || ''
    if (!/^[a-f0-9]{64}$/.test(token)) return marketingLinkPage(action, 'This link is invalid.', 400)
    const success = await submitMarketingToken(action, token)
    return success ? marketingLinkPage(action, action === 'confirm' ? 'Your marketing subscription is confirmed.' : 'You are unsubscribed from marketing emails.', 200, true) : marketingLinkPage(action, 'This link could not be used. It may be expired or already used. Manage Email Preferences in your profile, or contact support.', 400)
  } catch {
    return marketingLinkPage(action, 'The service is temporarily unavailable. Please reopen your email link and try again.', 503)
  }
}
