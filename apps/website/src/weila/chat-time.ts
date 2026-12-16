import type { WeilaUiTranslate } from '@vois/weila-sdk-ui/i18n'

const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

export function formatChatTime(created: number, t: WeilaUiTranslate): string {
  if (!created) return ''
  const elapsed = Date.now() - created
  if (elapsed < MINUTE_MS) return t('time.justNow')
  if (elapsed < HOUR_MS) {
    return t('time.minutesAgo', { minutes: Math.floor(elapsed / MINUTE_MS) })
  }
  if (elapsed < DAY_MS) {
    return t('time.hoursAgo', { hours: Math.floor(elapsed / HOUR_MS) })
  }

  const date = new Date(created)
  const yesterday = startOfDayOffset(1)
  if (isSameCalendarDay(date, yesterday)) {
    return t('time.yesterday', { time: clockTime(date) })
  }
  const days = Math.floor(elapsed / DAY_MS)
  if (days < 7) return t('time.daysAgo', { days })
  return date.toLocaleDateString()
}

function startOfDayOffset(daysBack: number): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack)
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function clockTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
