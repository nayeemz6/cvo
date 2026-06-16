import { NextRequest, NextResponse } from 'next/server'
import {
  CV_ALLOWED_EXTENSIONS,
  CV_ALLOWED_MIME_TYPES,
  CV_UPLOAD_MAX_BYTES,
  createRateLimitKey,
  enforceRateLimit,
  validateContentLength,
  validateUploadedFile,
} from '@/lib/server-security'

const MAIN_BACKEND_API_URL =
  process.env.MAIN_BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_MAIN_API_URL ||
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'https://cvoptimizer-api-108474676147.us-central1.run.app'

export const dynamic = 'force-dynamic'

const CV_UPLOAD_PATHS = new Set(['api/cv/extract-text', 'api/build-cv/import'])
const ANALYSIS_PATHS = new Set([
  'api/cv/analyze-job-fit',
  'api/cv/rewrite-sections',
  'api/cv/apply-rewrites',
])

function buildTargetUrl(request: NextRequest, path: string[]) {
  const incomingUrl = new URL(request.url)
  const targetUrl = new URL(`${MAIN_BACKEND_API_URL.replace(/\/$/, '')}/${path.join('/')}`)
  targetUrl.search = incomingUrl.search
  return targetUrl
}

function getPathKey(path: string[]) {
  return path.join('/')
}

async function validateProxyRequest(request: NextRequest, path: string[]) {
  const pathKey = getPathKey(path)

  if (CV_UPLOAD_PATHS.has(pathKey)) {
    const rateLimitResponse = enforceRateLimit(createRateLimitKey(request, `proxy:${pathKey}`), {
      maxRequests: 12,
      windowMs: 15 * 60 * 1000,
    })

    if (rateLimitResponse) {
      return rateLimitResponse
    }

    const contentLengthResponse = validateContentLength(request, CV_UPLOAD_MAX_BYTES + 256 * 1024)

    if (contentLengthResponse) {
      return contentLengthResponse
    }

    const clonedRequest = request.clone()
    const formData = await clonedRequest.formData().catch(() => null)
    const file = formData?.get('file')

    if (!(file instanceof File)) {
      return NextResponse.json({ message: 'Missing upload file.' }, { status: 400 })
    }

    const fileValidationError = validateUploadedFile(file, {
      allowedMimeTypes: CV_ALLOWED_MIME_TYPES,
      allowedExtensions: CV_ALLOWED_EXTENSIONS,
      maxBytes: CV_UPLOAD_MAX_BYTES,
      fieldName: 'CV file',
    })

    if (fileValidationError) {
      return NextResponse.json({ message: fileValidationError }, { status: 400 })
    }
  }

  if (ANALYSIS_PATHS.has(pathKey)) {
    const rateLimitResponse = enforceRateLimit(createRateLimitKey(request, `proxy:${pathKey}`), {
      maxRequests: 30,
      windowMs: 15 * 60 * 1000,
    })

    if (rateLimitResponse) {
      return rateLimitResponse
    }

    const contentLengthResponse = validateContentLength(request, 1024 * 1024)

    if (contentLengthResponse) {
      return contentLengthResponse
    }
  }

  return null
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params
  const validationResponse = await validateProxyRequest(request, path)

  if (validationResponse) {
    return validationResponse
  }

  const targetUrl = buildTargetUrl(request, path)
  const headers = new Headers(request.headers)

  headers.delete('host')
  headers.delete('connection')
  headers.delete('content-length')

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
