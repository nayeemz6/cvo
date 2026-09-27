import { describe, expect, it } from 'vitest'
import { buildUsersCsv } from '../lib/user-csv'

describe('admin user CSV export', () => {
  it('exports all supplied rows, not just the first page', () => {
    const csv = buildUsersCsv(Array.from({ length: 25 }, (_, i) => ({ id: `user-${i}` })))
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.split('\r\n')).toHaveLength(27)
    expect(csv).toContain('"user-24"')
  })

  it('escapes commas, quotes, line breaks and spreadsheet formulas', () => {
    const csv = buildUsersCsv([{ id: '1', displayName: 'Name, "quoted"\nSecond line',
      email: '=HYPERLINK("https://example.com")', phone: '+441234', location: '\t@SUM(1)' }])
    expect(csv).toContain('"Name, ""quoted""\nSecond line"')
    expect(csv).toContain('"\'=HYPERLINK(""https://example.com"")"')
    expect(csv).toContain('"\'+441234"')
    expect(csv).toContain('"\'\t@SUM(1)"')
  })

  it('supports API and Firestore dates and excludes unlisted private fields', () => {
    const user = { id: '1', createdAt: { _seconds: 0 }, lastLoginAt: { toDate: () => new Date('2026-01-01Z') },
      premiumExpiry: 'invalid', password: 'never-export-this', toolUsage: { cvOptimizer: { totalUses: 7, count: 1 } } }
    const csv = buildUsersCsv([user])
    expect(csv).toContain('1970-01-01T00:00:00.000Z')
    expect(csv).toContain('2026-01-01T00:00:00.000Z')
    expect(csv).toContain('"7"')
    expect(csv).not.toContain('never-export-this')
    expect(csv).not.toContain('Invalid Date')
  })

  it('handles an empty export and missing fields', () => {
    expect(buildUsersCsv([]).split('\r\n')).toHaveLength(2)
    expect(buildUsersCsv([{ id: '1' }])).toContain('"Unknown","Active","No"')
  })
})
