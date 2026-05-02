import { NextRequest, NextResponse } from 'next/server'

import { hasAdminAccess } from '@/lib/admin-access'
import { getFirebaseAdminAuth, getFirebaseAdminStorageBucket } from '@/lib/firebase-admin-server'

export const dynamic = 'force-dynamic'

type ErrorWithDetails = Error & {
  code?: number | string
  details?: unknown
  errors?: unknown
}

function getBearerToken(request: NextRequest) {
  const authorizationHeader = request.headers.get('authorization')

  if (!authorizationHeader?.startsWith('Bearer ')) {
    return null
  }

  return authorizationHeader.slice('Bearer '.length).trim()
}

async function verifyAdminRequest(request: NextRequest) {
  const token = getBearerToken(request)

  if (!token) {
    return NextResponse.json({ message: 'Missing authorization token.' }, { status: 401 })
  }

  try {
    const decodedToken = await getFirebaseAdminAuth().verifyIdToken(token)
    const isAdmin = hasAdminAccess({
      claims: decodedToken,
      email: decodedToken.email,
    })

    if (!isAdmin) {
      return NextResponse.json({ message: 'Admin access is required.' }, { status: 403 })
    }

    return null
  } catch (error) {
    console.error('Error verifying admin upload token:', error)
    return NextResponse.json({ message: 'Invalid or expired authorization token.' }, { status: 401 })
  }
}

function sanitizeFilename(filename: string) {
  const lastDotIndex = filename.lastIndexOf('.')
  const name = lastDotIndex > 0 ? filename.slice(0, lastDotIndex) : filename
  const extension = lastDotIndex > 0 ? filename.slice(lastDotIndex).toLowerCase() : ''

  const safeName = name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')

  return `${safeName || 'image'}${extension}`
}

function buildDownloadUrl(bucketName: string, objectPath: string, token: string) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`
}

function buildUploadErrorResponse(error: unknown) {
  const resolvedError = error as ErrorWithDetails
  const rawMessage =
    typeof resolvedError?.message === 'string' && resolvedError.message.trim()
      ? resolvedError.message.trim()
      : 'Failed to upload image.'
  const normalizedMessage = rawMessage.toLowerCase()
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || null

  let message = rawMessage

  if (normalizedMessage.includes('bucket') && normalizedMessage.includes('not exist')) {
    message = `Firebase Storage bucket "${bucketName ?? 'unknown'}" does not exist or is not linked to this project.`
  } else if (normalizedMessage.includes('bucket name not specified')) {
    message = 'Firebase Storage bucket is not configured. Set FIREBASE_STORAGE_BUCKET in the server environment.'
  } else if (normalizedMessage.includes('permission') || normalizedMessage.includes('access denied')) {
    message = 'The server does not have permission to write to the Firebase Storage bucket.'
  }

  return NextResponse.json(
    {
      message,
      details:
        process.env.NODE_ENV === 'development'
          ? {
              rawMessage,
              code: resolvedError?.code ?? null,
              bucketName,
              details: resolvedError?.details ?? null,
              errors: resolvedError?.errors ?? null,
            }
          : null,
    },
    { status: 500 }
  )
}

export async function POST(request: NextRequest) {
  const authErrorResponse = await verifyAdminRequest(request)

  if (authErrorResponse) {
    return authErrorResponse
  }

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    const folderValue = formData.get('folder')
    const folder =
      typeof folderValue === 'string' && folderValue.trim()
        ? folderValue.trim().replace(/^\/+|\/+$/g, '')
        : 'blog-images/content'

    if (!(file instanceof File)) {
      return NextResponse.json({ message: 'Missing upload file.' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = sanitizeFilename(file.name)
    const objectPath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${filename}`
    const downloadToken = crypto.randomUUID()

    const bucket = getFirebaseAdminStorageBucket()
    const bucketName = bucket.name
    const object = bucket.file(objectPath)

    await object.save(buffer, {
      resumable: false,
      metadata: {
        contentType: file.type || 'application/octet-stream',
        cacheControl: 'public,max-age=31536000,immutable',
        metadata: {
          firebaseStorageDownloadTokens: downloadToken,
        },
      },
    })

    return NextResponse.json({
      path: objectPath,
      downloadUrl: buildDownloadUrl(bucketName, objectPath, downloadToken),
    })
  } catch (error) {
    console.error('Error uploading blog image:', error)
    return buildUploadErrorResponse(error)
  }
}
