import { collection, getDocs, query } from 'firebase/firestore'

import { apiRequest } from '@/lib/api-client'
import { ApiError, unwrapEnvelopeData } from '@/lib/api-utils'
import { db } from '@/lib/firebase'

export interface NotificationPreferences {
  emailEnabled: boolean
  pushEnabled: boolean
  jobAlertsEnabled: boolean
}

export type NotificationEventType =
  | 'signup_welcome'
  | 'email_verification'
  | 'premium_started'
  | 'premium_cancelled'
  | 'premium_plan_changed'
  | 'premium_extended'
  | 'premium_terminated'
  | 'job_alert'
  | 'account_suspended'
  | 'account_deleted'

export interface NotificationQueueInput {
  userId: string
  email: string
  type: NotificationEventType
  title: string
  message: string
  preferences?: Partial<NotificationPreferences> | null
  metadata?: Record<string, unknown>
}

interface JobAlertDispatchInput {
  title: string
  company: string
  location?: string
  slug?: string
  category?: string
}

interface NotificationDispatchResponseData {
  queued?: boolean
  skipped?: boolean
}

interface NotificationDispatchResponseEnvelope {
  success?: boolean
  data?: NotificationDispatchResponseData
  error?: string | null
  meta?: Record<string, unknown>
}

interface JobAlertDispatchResponseEnvelope {
  success?: boolean
  data?: {
    queued?: number
  }
  error?: string | null
  meta?: Record<string, unknown>
}

interface NotificationDispatchFallbackUser {
  id: string
  uid?: string
  email?: string
  active?: boolean
  notificationPreferences?: Partial<NotificationPreferences> | null
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  emailEnabled: true,
  pushEnabled: false,
  jobAlertsEnabled: false,
}

export function mergeNotificationPreferences(
  preferences?: Partial<NotificationPreferences> | null
): NotificationPreferences {
  return {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...(preferences || {}),
  }
}

export async function queueNotification(input: NotificationQueueInput) {
  const preferences = mergeNotificationPreferences(input.preferences)

  if (input.type === 'job_alert' && !preferences.jobAlertsEnabled) {
    return
  }

  if (!preferences.emailEnabled && !preferences.pushEnabled) {
    return
  }

  try {
    await apiRequest<NotificationDispatchResponseData | NotificationDispatchResponseEnvelope>(
      '/api/notifications/dispatch', {
        method: 'POST',
        body: { ...input, preferences },
      }
    )
  } catch (error) {
    const code =
      typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code || '') : ''

    if (code === 'permission-denied') {
      return
    }

    console.error('Unable to queue notification event:', error)
  }
}

export async function notifyOptedInUsersAboutJob(job: JobAlertDispatchInput) {
  try {
    const response = await apiRequest<
      { queued?: number } | JobAlertDispatchResponseEnvelope
    >('/api/admin/notifications/job-alerts', {
      method: 'POST',
      body: job,
    })
    const payload = unwrapEnvelopeData<{ queued?: number }>(response)

    return {
      mode: 'backend' as const,
      queued: typeof payload?.queued === 'number' ? payload.queued : 0,
    }
  } catch (error) {
    if (!(error instanceof ApiError) || ![0, 401, 403, 404, 405, 501].includes(error.status)) {
      throw error
    }
  }

  const usersSnapshot = await getDocs(query(collection(db, 'users')))
  const recipients = usersSnapshot.docs
    .map((snapshot) => ({ id: snapshot.id, ...(snapshot.data() as Omit<NotificationDispatchFallbackUser, 'id'>) }))
    .filter((user) => {
      const preferences = mergeNotificationPreferences(user.notificationPreferences)
      return user.active !== false && Boolean(user.email) && preferences.emailEnabled && preferences.jobAlertsEnabled
    })

  const jobLink = job.slug ? `${window.location.origin}/jobs/${job.slug}` : `${window.location.origin}/jobs`
  const baseMessage = [
    `${job.title} at ${job.company} has just been published on CVOPTIMIZER.`,
    job.location ? `Location: ${job.location}` : null,
    `View job: ${jobLink}`,
  ]
    .filter(Boolean)
    .join('\n')

  await Promise.all(
    recipients.map((user) =>
      queueNotification({
        userId: user.uid || user.id,
        email: user.email || '',
        type: 'job_alert',
        title: `New job alert: ${job.title}`,
        message: baseMessage,
        preferences: user.notificationPreferences,
        metadata: {
          slug: job.slug,
          category: job.category,
          company: job.company,
        },
      })
    )
  )

  return {
    mode: 'firestore-fallback' as const,
    queued: recipients.length,
  }
}
