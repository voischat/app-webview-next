export type ReminderPeriod = 'am' | 'pm'

export interface ReminderTimeParts {
  period: ReminderPeriod
  hour: number
  minute: number
}

const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/

export const REMINDER_PERIODS = ['am', 'pm'] as const
export const REMINDER_HOURS = Array.from({ length: 12 }, (_, index) => index + 1)
export const REMINDER_MINUTES = Array.from({ length: 60 }, (_, index) => index)

function fallbackTime(): ReminderTimeParts {
  return { period: 'am', hour: 12, minute: 0 }
}

export function parseReminderTime(value: string): ReminderTimeParts {
  const match = TIME_PATTERN.exec(value)
  if (!match) return fallbackTime()
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return fallbackTime()
  const period: ReminderPeriod = hours < 12 ? 'am' : 'pm'
  const hour = hours % 12 === 0 ? 12 : hours % 12
  return { period, hour, minute: minutes }
}

export function formatReminderTime(parts: ReminderTimeParts): string {
  const hours = parts.period === 'pm' ? (parts.hour % 12) + 12 : parts.hour % 12
  return `${String(hours).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
}
