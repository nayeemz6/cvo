import { createSign } from 'crypto'

type GoogleAnalyticsMetricValue = {
  value?: string
}

type GoogleAnalyticsDimensionValue = {
  value?: string
}

type GoogleAnalyticsRow = {
  dimensionValues?: GoogleAnalyticsDimensionValue[]
  metricValues?: GoogleAnalyticsMetricValue[]
}

type GoogleAnalyticsResponse = {
  rows?: GoogleAnalyticsRow[]
}

type RunReportRequest = {
  dimensions?: Array<{ name: string }>
  metrics: Array<{ name: string }>
  dateRanges: Array<{ startDate: string; endDate: string }>
  orderBys?: Array<Record<string, unknown>>
  limit?: number
}

const GOOGLE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_ANALYTICS_API_URL = 'https://analyticsdata.googleapis.com/v1beta'

function base64UrlEncode(input: string | Buffer) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function getGoogleAnalyticsConfig() {
  const propertyId = process.env.GA_PROPERTY_ID
  const clientEmail = process.env.GA_CLIENT_EMAIL
  const privateKey = process.env.GA_PRIVATE_KEY?.replace(/\\n/g, '\n')

  if (!propertyId || !clientEmail || !privateKey) {
    return null
  }

  return { propertyId, clientEmail, privateKey }
}

async function getGoogleAccessToken() {
  const config = getGoogleAnalyticsConfig()

  if (!config) {
    return null
  }

  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', typ: 'JWT' }
  const payload = {
    iss: config.clientEmail,
    scope: GOOGLE_OAUTH_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    exp: now + 3600,
    iat: now,
  }

  const encodedHeader = base64UrlEncode(JSON.stringify(header))
  const encodedPayload = base64UrlEncode(JSON.stringify(payload))
  const unsignedToken = `${encodedHeader}.${encodedPayload}`

  const signer = createSign('RSA-SHA256')
  signer.update(unsignedToken)
  signer.end()

  const assertion = `${unsignedToken}.${base64UrlEncode(signer.sign(config.privateKey))}`

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    cache: 'no-store',
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Failed to get Google access token: ${response.status} ${errorText}`)
  }

  const data = (await response.json()) as { access_token?: string }

  if (!data.access_token) {
    throw new Error('Google access token missing in token response')
  }

  return {
    accessToken: data.access_token,
    propertyId: config.propertyId,
  }
}

async function runReport(request: RunReportRequest) {
  const auth = await getGoogleAccessToken()

  if (!auth) {
    return null
  }

  const response = await fetch(
    `${GOOGLE_ANALYTICS_API_URL}/properties/${auth.propertyId}:runReport`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      cache: 'no-store',
    }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Failed to fetch Google Analytics report: ${response.status} ${errorText}`)
  }

  return (await response.json()) as GoogleAnalyticsResponse
}

function getMetricValue(row: GoogleAnalyticsRow | undefined, index = 0) {
  return Number(row?.metricValues?.[index]?.value || 0)
}

function getDimensionValue(row: GoogleAnalyticsRow | undefined, index = 0) {
  return row?.dimensionValues?.[index]?.value || ''
}

export type VisitorAnalyticsRange = '1d' | '7d' | '30d'

const visitorAnalyticsRanges: Record<
  VisitorAnalyticsRange,
  {
    startDate: string
    dailyLimit: number
  }
> = {
  '1d': {
    startDate: 'today',
    dailyLimit: 1,
  },
  '7d': {
    startDate: '6daysAgo',
    dailyLimit: 7,
  },
  '30d': {
    startDate: '29daysAgo',
    dailyLimit: 30,
  },
}

export function getSafeVisitorAnalyticsRange(value: string | null | undefined): VisitorAnalyticsRange {
  return value === '1d' || value === '30d' ? value : '7d'
}

function formatGaDate(value: string) {
  if (!/^\d{8}$/.test(value)) {
    return value
  }

  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(4, 6)) - 1
  const day = Number(value.slice(6, 8))

  return new Date(year, month, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

export async function getVisitorAnalytics(range: VisitorAnalyticsRange = '7d') {
  const config = getGoogleAnalyticsConfig()
  const selectedRange = visitorAnalyticsRanges[range] || visitorAnalyticsRanges['7d']

  if (!config) {
    return {
      configured: false,
      summary: null,
      dailyVisitors: [],
      topPages: [],
      trafficSources: [],
      trafficSourcesDaily: [],
    }
  }

  const [summaryReport, dailyReport, topPagesReport, trafficSourcesReport, trafficSourcesDailyReport] = await Promise.all([
    runReport({
      metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }, { name: 'sessions' }],
      dateRanges: [{ startDate: selectedRange.startDate, endDate: 'today' }],
    }),
    runReport({
      dimensions: [{ name: 'date' }],
      metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
      dateRanges: [{ startDate: selectedRange.startDate, endDate: 'today' }],
      orderBys: [{ dimension: { dimensionName: 'date' } }],
      limit: selectedRange.dailyLimit,
    }),
    runReport({
      dimensions: [{ name: 'pagePath' }],
      metrics: [{ name: 'screenPageViews' }],
      dateRanges: [{ startDate: selectedRange.startDate, endDate: 'today' }],
      orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
      limit: 12,
    }),
    runReport({
      dimensions: [{ name: 'sessionSource' }],
      metrics: [{ name: 'sessions' }],
      dateRanges: [{ startDate: selectedRange.startDate, endDate: 'today' }],
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit: 50,
    }),
    runReport({
      dimensions: [{ name: 'date' }, { name: 'sessionSource' }],
      metrics: [{ name: 'sessions' }],
      dateRanges: [{ startDate: selectedRange.startDate, endDate: 'today' }],
      orderBys: [
        { dimension: { dimensionName: 'date' } },
        { metric: { metricName: 'sessions' }, desc: true },
      ],
      limit: 500,
    }),
  ])

  const trafficSourceMatchers = [
    { id: 'direct', label: 'Direct', matches: ['(direct)', 'direct'] },
    { id: 'bing', label: 'Bing Search', matches: ['bing'] },
    { id: 'facebook', label: 'Facebook', matches: ['facebook', 'fb'] },
    { id: 'google', label: 'Google', matches: ['google'] },
    { id: 'x', label: 'X', matches: ['x.com', 't.co', 'twitter', 'x /'] },
    { id: 'instagram', label: 'Instagram', matches: ['instagram', 'ig'] },
    { id: 'linkedin', label: 'LinkedIn', matches: ['linkedin', 'lnkd'] },
    { id: 'other', label: 'Other', matches: [] },
  ] as const

  const trafficSourceTotals = trafficSourceMatchers.reduce<Record<string, number>>((acc, source) => {
    acc[source.id] = 0
    return acc
  }, {})

  const trafficSourcesDailyMap = new Map<
    string,
    {
      date: string
      direct: number
      bing: number
      facebook: number
      google: number
      x: number
      instagram: number
      linkedin: number
      other: number
    }
  >()

  const getMatchedTrafficSource = (sourceValue: string) =>
    trafficSourceMatchers.find((source) =>
      source.id === 'other' ? false : source.matches.some((match) => sourceValue.includes(match))
    ) || trafficSourceMatchers.find((source) => source.id === 'other')!

  trafficSourcesReport?.rows?.forEach((row) => {
    const sourceValue = getDimensionValue(row, 0).toLowerCase()
    const sessions = getMetricValue(row, 0)
    const matchedSource = getMatchedTrafficSource(sourceValue)
    trafficSourceTotals[matchedSource.id] += sessions
  })

  trafficSourcesDailyReport?.rows?.forEach((row) => {
    const rawDate = getDimensionValue(row, 0)
    const sourceValue = getDimensionValue(row, 1).toLowerCase()
    const sessions = getMetricValue(row, 0)
    const date = formatGaDate(rawDate)
    const matchedSource = getMatchedTrafficSource(sourceValue)

    const currentRow = trafficSourcesDailyMap.get(date) || {
      date,
      direct: 0,
      bing: 0,
      facebook: 0,
      google: 0,
      x: 0,
      instagram: 0,
      linkedin: 0,
      other: 0,
    }

    currentRow[
      matchedSource.id as 'direct' | 'bing' | 'facebook' | 'google' | 'x' | 'instagram' | 'linkedin' | 'other'
    ] += sessions
    trafficSourcesDailyMap.set(date, currentRow)
  })

  return {
    configured: true,
    summary: {
      activeUsers: getMetricValue(summaryReport?.rows?.[0], 0),
      pageViews: getMetricValue(summaryReport?.rows?.[0], 1),
      sessions: getMetricValue(summaryReport?.rows?.[0], 2),
    },
    dailyVisitors:
      dailyReport?.rows?.map((row) => ({
        date: formatGaDate(getDimensionValue(row, 0)),
        activeUsers: getMetricValue(row, 0),
        pageViews: getMetricValue(row, 1),
      })) || [],
    topPages:
      topPagesReport?.rows
        ?.map((row) => ({
          page: getDimensionValue(row, 0) || '/',
          pageViews: getMetricValue(row, 0),
        }))
        .filter((row) => row.page && !row.page.startsWith('/admin'))
        .slice(0, 5) || [],
    trafficSources: trafficSourceMatchers.map((source) => ({
      source: source.label,
      sessions: trafficSourceTotals[source.id] || 0,
    })),
    trafficSourcesDaily: Array.from(trafficSourcesDailyMap.values()),
  }
}
