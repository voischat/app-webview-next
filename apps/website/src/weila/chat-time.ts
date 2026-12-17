export type ChatTimeTranslate = (key: string, params?: Record<string, string | number>) => string

const MINUTE_MS = 60_000

export const SEPARATOR_GAP_MS = 5 * MINUTE_MS

export function formatChatListTime(created: number, t: ChatTimeTranslate): string {
  if (!created) return ''
  const date = new Date(normalizeCreatedMs(created))
  if (isToday(date)) return clockTime(date)
  if (isYesterday(date)) return t('chat.yesterday')
  return shortDate(date)
}

export function formatChatSeparatorTime(created: number, t: ChatTimeTranslate): string {
  if (!created) return ''
  const date = new Date(normalizeCreatedMs(created))
  const time = clockTime(date)
  if (isToday(date)) return time
  if (isYesterday(date)) return `${t('chat.yesterday')} ${time}`
  return `${date.toLocaleDateString()} ${time}`
}

export function normalizeCreatedMs(created: number): number {
  return created < 1e11 ? created * 1000 : created
}

function isToday(date: Date): boolean {
  return isSameCalendarDay(date, new Date())
}

function isYesterday(date: Date): boolean {
  const now = new Date()
  return isSameCalendarDay(date, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function clockTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
}

function shortDate(date: Date): string {
  const year = String(date.getFullYear() % 100).padStart(2, '0')
  return `${year}/${date.getMonth() + 1}/${date.getDate()}`
}
