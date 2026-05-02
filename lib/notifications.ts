import { addDoc, collection, getDocs, query, serverTimestamp } from 'firebase/firestore'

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

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function buildEmailHtml(title: string, message: string) {
  const safeTitle = escapeHtml(title)
  const safeMessage = escapeHtml(message).replaceAll('\n', '<br />')

  return `
    <div style="font-family: Arial, sans-serif; background: #f8fafc; padding: 24px;">
      <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: #0f172a; color: #ffffff; padding: 20px 24px;">
          <h1 style="margin: 0; font-size: 24px; line-height: 1.3;">${safeTitle}</h1>
        </div>
        <div style="padding: 24px; color: #0f172a; font-size: 15px; line-height: 1.7;">
          <p style="margin: 0 0 16px;">${safeMessage}</p>
          <p style="margin: 0; color: #475569;">CVOPTIMIZER</p>
        </div>
      </div>
    </div>
  `.trim()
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
    try {
      const response = await apiRequest<
        NotificationDispatchResponseData | NotificationDispatchResponseEnvelope
      >('/api/notifications/dispatch', {
        method: 'POST',
        body: {
          ...input,
          preferences,
        },
      })

      const dispatchResult = unwrapEnvelopeData<NotificationDispatchResponseData>(response)

      if (dispatchResult?.skipped) {
        return
      }

      return
    } catch (error) {
      if (
        error instanceof ApiError &&
        [0, 401, 403, 404, 405, 501].includes(error.status)
      ) {
        // Keep a local queue fallback only when the notification backend is unreachable or unavailable.
      } else {
        throw error
      }
    }

    const writes: Promise<unknown>[] = []

    if (preferences.emailEnabled) {
      writes.push(
        addDoc(collection(db, 'mail'), {
          to: [input.email],
          message: {
            subject: input.title,
            text: input.message,
            html: buildEmailHtml(input.title, input.message),
          },
          metadata: {
            userId: input.userId,
            type: input.type,
            ...(input.metadata || {}),
          },
          createdAt: serverTimestamp(),
        })
      )
    }

    if (preferences.pushEnabled) {
      writes.push(
        addDoc(collection(db, 'notification_events'), {
          userId: input.userId,
          email: input.email,
          type: input.type,
          title: input.title,
          message: input.message,
          channels: ['push'],
          status: 'queued',
          metadata: input.metadata || {},
          createdAt: serverTimestamp(),
        })
      )
    }

    await Promise.all(writes)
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
