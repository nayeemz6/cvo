import { doc, getDoc, increment, serverTimestamp, updateDoc } from 'firebase/firestore'

import { db } from '@/lib/firebase'
import { requiresPremiumToolAccess, type PremiumSettings, type PremiumTool } from '@/lib/premium'

export type LimitedTool = PremiumTool

interface ToolUsageRecord {
  date: string
  count: number
  totalUses?: number
  lastUsedAt?: unknown
}

interface ToolUsageStatus {
  limited: boolean
  premiumRequired: boolean
  limit: number | null
  used: number
  remaining: number | null
  reached: boolean
}

interface ToolUsageParams {
  tool: LimitedTool
  userId?: string | null
  isPremiumUser: boolean
  premiumSettings: PremiumSettings
}

interface ToolUsageAllowanceResult {
  allowed: boolean
  status: ToolUsageStatus
}

interface RecordSuccessfulToolUsageParams extends ToolUsageParams {
  status: ToolUsageStatus
}

const GUEST_USAGE_STORAGE_KEY = 'cvo-tool-usage'

function getTodayKey(date = new Date()) {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getToolLimitEnabled(tool: LimitedTool, premiumSettings: PremiumSettings) {
  if (tool === 'cvOptimizer') {
    return premiumSettings.cvOptimizerDailyLimitEnabled
  }

  if (tool === 'atsChecker') {
    return premiumSettings.atsCheckerDailyLimitEnabled
  }

  return premiumSettings.coverLetterDailyLimitEnabled
}

function buildUnlimitedStatus(): ToolUsageStatus {
  return {
    limited: false,
    premiumRequired: false,
    limit: null,
    used: 0,
    remaining: null,
    reached: false,
  }
}

function buildLimitedStatus(limit: number, used: number): ToolUsageStatus {
  const safeUsed = Math.max(0, used)

  return {
    limited: true,
    premiumRequired: false,
    limit,
    used: safeUsed,
    remaining: Math.max(0, limit - safeUsed),
    reached: safeUsed >= limit,
  }
}

function readGuestUsageMap(): Record<string, ToolUsageRecord> {
  if (typeof window === 'undefined') {
    return {}
  }

  try {
    const stored = window.localStorage.getItem(GUEST_USAGE_STORAGE_KEY)
    if (!stored) {
      return {}
    }

    const parsed = JSON.parse(stored)
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, ToolUsageRecord> : {}
  } catch {
    return {}
  }
}

function writeGuestUsageMap(value: Record<string, ToolUsageRecord>) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(GUEST_USAGE_STORAGE_KEY, JSON.stringify(value))
}

function getValidUsageCount(record: ToolUsageRecord | undefined, todayKey: string) {
  if (!record || record.date !== todayKey) {
    return 0
  }

  return Number.isFinite(record.count) ? Math.max(0, record.count) : 0
}

export async function getToolUsageStatus({
  tool,
  userId,
  isPremiumUser,
  premiumSettings,
}: ToolUsageParams): Promise<ToolUsageStatus> {
  if (requiresPremiumToolAccess(premiumSettings, isPremiumUser, tool)) {
    return buildPremiumRequiredStatus()
  }

  if (!getToolLimitEnabled(tool, premiumSettings)) {
    return buildUnlimitedStatus()
  }

  if (premiumSettings.premiumEnabled && isPremiumUser) {
    return buildUnlimitedStatus()
  }

  const limit = premiumSettings.freeDailyToolLimit
  const todayKey = getTodayKey()

  if (userId) {
    const userSnap = await getDoc(doc(db, 'users', userId))
    const toolUsage = (userSnap.data()?.toolUsage || {}) as Record<string, ToolUsageRecord | undefined>
    const used = getValidUsageCount(toolUsage[tool], todayKey)
    return buildLimitedStatus(limit, used)
  }

  const guestUsage = readGuestUsageMap()
  const used = getValidUsageCount(guestUsage[tool], todayKey)
  return buildLimitedStatus(limit, used)
}

export async function checkToolUsageAllowance(params: ToolUsageParams): Promise<ToolUsageAllowanceResult> {
  const status = await getToolUsageStatus(params)

  return {
    allowed: !status.limited || (!status.reached && status.limit !== null),
    status,
  }
}

function buildPremiumRequiredStatus(): ToolUsageStatus {
  return {
    limited: true,
    premiumRequired: true,
    limit: null,
    used: 0,
    remaining: 0,
    reached: true,
  }
}

export async function recordSuccessfulToolUsage({
  tool,
  userId,
  status,
}: RecordSuccessfulToolUsageParams): Promise<ToolUsageStatus> {
  const nextStatus = status.limited && status.limit !== null
    ? buildLimitedStatus(status.limit, status.used + 1)
    : status

  if (userId) {
    if (status.limited) {
      await updateDoc(doc(db, 'users', userId), {
        [`toolUsage.${tool}.date`]: getTodayKey(),
        [`toolUsage.${tool}.count`]: status.used + 1,
        [`toolUsage.${tool}.totalUses`]: increment(1),
        [`toolUsage.${tool}.lastUsedAt`]: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    } else {
      await updateDoc(doc(db, 'users', userId), {
        [`toolUsage.${tool}.totalUses`]: increment(1),
        [`toolUsage.${tool}.lastUsedAt`]: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
  } else if (status.limited) {
    const nextCount = status.used + 1
    const todayKey = getTodayKey()
    const guestUsage = readGuestUsageMap()
    guestUsage[tool] = {
      date: todayKey,
      count: nextCount,
    }
    writeGuestUsageMap(guestUsage)
  }

  return nextStatus
}
