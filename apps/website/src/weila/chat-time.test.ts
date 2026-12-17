import { describe, expect, it } from 'vite-plus/test'
import { formatChatListTime, formatChatSeparatorTime, normalizeCreatedMs } from './chat-time'

function recordingT(key: string, params?: Record<string, string | number>): string {
  if (!params) return key
  const rendered = Object.entries(params)
    .map(([name, value]) => `${name}=${value}`)
    .join(',')
  return `${key}?${rendered}`
}

function atHour(daysBack: number, hour: number, minute = 5): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, hour, minute)
}

describe('normalizeCreatedMs', () => {
  it('passes millisecond timestamps through', () => {
    const ms = Date.now()
    expect(normalizeCreatedMs(ms)).toBe(ms)
  })

  it('scales second-based sdk timestamps to milliseconds', () => {
    const seconds = Math.floor(Date.now() / 1000)
    expect(normalizeCreatedMs(seconds)).toBe(seconds * 1000)
  })
})

describe('formatChatListTime', () => {
  it('formats today as a clock time', () => {
    const label = formatChatListTime(atHour(0, 12, 2).getTime(), recordingT)
    expect(label).toMatch(/^\d{2}:\d{2}$/)
  })

  it('labels yesterday with the locale word', () => {
    expect(formatChatListTime(atHour(1, 9).getTime(), recordingT)).toBe('chat.yesterday')
  })

  it('formats older messages as a two-digit-year short date', () => {
    const label = formatChatListTime(atHour(30, 9).getTime(), recordingT)
    expect(label).toMatch(/^\d{2}\/\d{1,2}\/\d{1,2}$/)
  })

  it('normalizes second-based timestamps from the sdk', () => {
    const seconds = Math.floor(atHour(0, 12, 2).getTime() / 1000)
    expect(formatChatListTime(seconds, recordingT)).toMatch(/^\d{2}:\d{2}$/)
  })

  it('returns an empty label without a timestamp', () => {
    expect(formatChatListTime(0, recordingT)).toBe('')
  })
})

describe('formatChatSeparatorTime', () => {
  it('renders today as a bare clock time', () => {
    const label = formatChatSeparatorTime(atHour(0, 12, 2).getTime(), recordingT)
    expect(label).toMatch(/^\d{2}:\d{2}$/)
  })

  it('prefixes the yesterday label', () => {
    const label = formatChatSeparatorTime(atHour(1, 21).getTime(), recordingT)
    expect(label.startsWith('chat.yesterday ')).toBe(true)
    expect(label).toMatch(/\d{2}:\d{2}$/)
  })

  it('renders older messages with a date and time', () => {
    const label = formatChatSeparatorTime(atHour(30, 9).getTime(), recordingT)
    expect(label).toContain('/')
    expect(label).toMatch(/\d{2}:\d{2}$/)
  })

  it('returns an empty label without a timestamp', () => {
    expect(formatChatSeparatorTime(0, recordingT)).toBe('')
  })
})
