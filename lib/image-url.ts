const GOOGLE_PHOTOS_HOSTS = [
  'photos.google.com',
  'photos.app.goo.gl',
  'lh3.googleusercontent.com',
  'googleusercontent.com',
  'drive.google.com',
]

export function parseUrl(value: string) {
  try {
    return new URL(value.trim())
  } catch {
    return null
  }
}

export function isValidHttpUrl(value: string) {
  const url = parseUrl(value)
  return Boolean(url && (url.protocol === 'http:' || url.protocol === 'https:'))
}

export function isUnsupportedSharedImageUrl(value: string) {
  const url = parseUrl(value)
  if (!url) return false

  const host = url.hostname.toLowerCase()
  const isGooglePhotosHost = GOOGLE_PHOTOS_HOSTS.some(
    (candidate) => host === candidate || host.endsWith(`.${candidate}`)
  )

  if (!isGooglePhotosHost) {
    return false
  }

  if (host === 'lh3.googleusercontent.com' && url.searchParams.has('authuser') === false) {
    return false
  }

  return true
}

export function getUnsupportedImageUrlMessage(value: string) {
  if (isUnsupportedSharedImageUrl(value)) {
    return 'Google Photos and Google Drive share links are not direct image files. Use a direct image URL, Firebase Storage URL, or an image host that serves the file itself.'
  }

  return 'Use a direct http or https image URL.'
}
