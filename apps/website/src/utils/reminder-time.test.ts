import { describe, expect, it } from 'vite-plus/test'
import {
  REMINDER_HOURS,
  REMINDER_MINUTES,
  REMINDER_PERIODS,
  formatReminderTime,
  parseReminderTime,
  type ReminderTimeParts,
} from './reminder-time'

const PARSE_CASES: Array<{ input: string; expected: ReminderTimeParts }> = [
  { input: '00:00', expected: { period: 'am', hour: 12, minute: 0 } },
  { input: '00:05', expected: { period: 'am', hour: 12, minute: 5 } },
  { input: '08:00', expected: { period: 'am', hour: 8, minute: 0 } },
  { input: '11:59', expected: { period: 'am', hour: 11, minute: 59 } },
  { input: '12:00', expected: { period: 'pm', hour: 12, minute: 0 } },
  { input: '12:30', expected: { period: 'pm', hour: 12, minute: 30 } },
  { input: '13:05', expected: { period: 'pm', hour: 1, minute: 5 } },
  { input: '17:32', expected: { period: 'pm', hour: 5, minute: 32 } },
  { input: '23:59', expected: { period: 'pm', hour: 11, minute: 59 } },
  { input: '8:05', expected: { period: 'am', hour: 8, minute: 5 } },
  { input: '0:05', expected: { period: 'am', hour: 12, minute: 5 } },
]

const INVALID_CASES = ['', 'abc', '12', '12:5', '24:00', '25:00', '12:60', '-1:00', '08:00:00']

const FORMAT_CASES: Array<{ parts: ReminderTimeParts; expected: string }> = [
  { parts: { period: 'am', hour: 12, minute: 0 }, expected: '00:00' },
  { parts: { period: 'am', hour: 12, minute: 5 }, expected: '00:05' },
  { parts: { period: 'am', hour: 8, minute: 0 }, expected: '08:00' },
  { parts: { period: 'am', hour: 1, minute: 0 }, expected: '01:00' },
  { parts: { period: 'pm', hour: 12, minute: 0 }, expected: '12:00' },
  { parts: { period: 'pm', hour: 12, minute: 30 }, expected: '12:30' },
  { parts: { period: 'pm', hour: 1, minute: 5 }, expected: '13:05' },
  { parts: { period: 'pm', hour: 5, minute: 32 }, expected: '17:32' },
  { parts: { period: 'pm', hour: 11, minute: 59 }, expected: '23:59' },
]

describe('reminder time helpers', () => {
  it('exposes the wheel ranges', () => {
    expect(REMINDER_PERIODS).toEqual(['am', 'pm'])
    expect(REMINDER_HOURS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(REMINDER_MINUTES).toHaveLength(60)
    expect(REMINDER_MINUTES[0]).toBe(0)
    expect(REMINDER_MINUTES[59]).toBe(59)
  })

  it.each(PARSE_CASES)('parses $input into 12-hour parts', ({ input, expected }) => {
    expect(parseReminderTime(input)).toEqual(expected)
  })

  it.each(INVALID_CASES)('falls back to 上午 12:00 for %j', (input) => {
    expect(parseReminderTime(input)).toEqual({ period: 'am', hour: 12, minute: 0 })
  })

  it.each(FORMAT_CASES)('formats $expected as 24-hour HH:mm', ({ parts, expected }) => {
    expect(formatReminderTime(parts)).toBe(expected)
  })

  it('keeps every minute of the day stable through a parse and format round trip', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      for (let minute = 0; minute < 60; minute += 1) {
        const value = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
        expect(formatReminderTime(parseReminderTime(value))).toBe(value)
      }
    }
  })
})
