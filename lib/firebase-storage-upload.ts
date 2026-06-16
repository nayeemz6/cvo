import { auth } from '@/lib/firebase'

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
])

export function validateImageFile(file: File) {
  if (!IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error('Use a valid image file such as JPG, PNG, WEBP, GIF, or SVG.')
  }

  const maxSizeBytes = 8 * 1024 * 1024
  if (file.size > maxSizeBytes) {
    throw new Error('Image is too large. Use a file smaller than 8 MB.')
  }
}

export async function uploadImageToFirebaseStorage(file: File, folder = 'blog-images') {
  validateImageFile(file)

  const currentUser = auth.currentUser

  if (!currentUser) {
    throw new Error('You must be signed in as an admin to upload images.')
  }

  const token = await currentUser.getIdToken()
  const formData = new FormData()
  formData.append('file', file)
  formData.append('folder', folder)

  const response = await fetch('/api/admin/uploads/blog-image', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  })

  const payload = (await response.json().catch(() => null)) as
    | {
        downloadUrl?: string
        path?: string
        message?: string
        details?: {
          rawMessage?: string | null
          code?: string | number | null
          bucketName?: string | null
        } | null
      }
    | null

  if (!response.ok || !payload?.downloadUrl || !payload.path) {
    const detailsSuffix =
      payload?.details?.rawMessage && payload.details.rawMessage !== payload?.message
        ? ` (${payload.details.rawMessage})`
        : ''
    throw new Error(
      `${payload?.message || 'Failed to upload the image to Firebase Storage.'}${detailsSuffix}`
    )
  }

  return { downloadUrl: payload.downloadUrl, path: payload.path }
}
