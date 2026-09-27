import { NextRequest, NextResponse } from 'next/server'

const MAIN_BACKEND_API_URL =
  process.env.MAIN_BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_MAIN_API_URL ||
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'https://cvoptimizer-api-108474676147.us-central1.run.app'

export const dynamic = 'force-dynamic'

function buildTargetUrl(request: NextRequest, path: string[]) {
  const incomingUrl = new URL(request.url)
  const targetUrl = new URL(`${MAIN_BACKEND_API_URL.replace(/\/$/, '')}/${path.join('/')}`)
  targetUrl.search = incomingUrl.search
  return targetUrl
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params
  const targetUrl = buildTargetUrl(request, path)
  const headers = new Headers(request.headers)

  headers.delete('host')
  headers.delete('connection')
  headers.delete('content-length')
  headers.delete('x-cvo-web-secret')
  const webProxySecret = process.env.WEB_PROXY_SECRET
  if (!webProxySecret) {
    return NextResponse.json({ message: 'The website API connection is not configured.' }, { status: 503 })
  }
  headers.set('x-client-platform', 'web')
  headers.set('x-cvo-web-secret', webProxySecret)

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store',
    redirect: 'manual',
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const body = await request.arrayBuffer()

    if (body.byteLength > 0) {
      init.body = body
    }
  }

  try {
    const upstreamResponse = await fetch(targetUrl, init)
    const responseHeaders = new Headers(upstreamResponse.headers)

    responseHeaders.delete('content-length')
    responseHeaders.delete('content-encoding')

    return new NextResponse(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    })
  } catch (error) {
    console.error('Error proxying backend request:', error)

    return NextResponse.json(
      {
        message: 'Unable to reach the backend service. Please confirm the API server is running and reachable.',
      },
      { status: 502 }
    )
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context)
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context)
}

export async function PUT(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context)
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context)
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(request, context)
}
