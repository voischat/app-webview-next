import { describe, expect, it } from 'vite-plus/test'
import { formatChatTime } from './chat-time'

function recordingT(key: string, params?: Record<string, string | number>): string {
  if (!params) return key
  const rendered = Object.entries(params)
    .map(([name, value]) => `${name}=${value}`)
    .join(',')
  return `${key}?${rendered}`
}

describe('formatChatTime', () => {
  it('labels anything under a minute as just now', () => {
    expect(formatChatTime(Date.now() - 30_000, recordingT)).toBe('time.justNow')
  })

  it('labels whole minutes', () => {
    expect(formatChatTime(Date.now() - 5 * 60_000, recordingT)).toBe('time.minutesAgo?minutes=5')
  })

  it('labels whole hours within a day', () => {
    expect(formatChatTime(Date.now() - 3 * 3_600_000, recordingT)).toBe('time.hoursAgo?hours=3')
  })

  it('labels the previous calendar day as yesterday with a clock time', () => {
    const created = startOfToday().getTime() - 12 * 3_600_000
    const label = formatChatTime(created, recordingT)
    expect(label.startsWith('time.yesterday?time=')).toBe(true)
  })

  it('labels days beyond yesterday within a week', () => {
    expect(formatChatTime(Date.now() - 4 * 86_400_000, recordingT)).toBe('time.daysAgo?days=4')
  })

  it('falls back to a locale date beyond a week', () => {
    const created = Date.now() - 30 * 86_400_000
    const label = formatChatTime(created, recordingT)
    expect(label.startsWith('time.')).toBe(false)
    expect(label.length).toBeGreaterThan(0)
  })
})

function startOfToday(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}
