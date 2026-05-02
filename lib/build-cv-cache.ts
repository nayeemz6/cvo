function getBuildCvCacheKey(userId: string) {
  return `build-cv:last:${userId}`
}

export function getLastBuildCvId(userId?: string | null) {
  if (!userId || typeof window === 'undefined') {
    return ''
  }

  return window.localStorage.getItem(getBuildCvCacheKey(userId)) || ''
}

export function setLastBuildCvId(userId: string | null | undefined, cvId: string | null | undefined) {
  if (!userId || typeof window === 'undefined') {
    return
  }

  if (!cvId) {
    window.localStorage.removeItem(getBuildCvCacheKey(userId))
    return
  }

  window.localStorage.setItem(getBuildCvCacheKey(userId), cvId)
}
