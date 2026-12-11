import type { ReminderRepeat } from '~/utils/device-api'

type Translate = (key: string, named?: Record<string, string | number>) => string

const DAY_KEYS = [
  'reminderDayMon',
  'reminderDayTue',
  'reminderDayWed',
  'reminderDayThu',
  'reminderDayFri',
  'reminderDaySat',
  'reminderDaySun',
] as const

export function reminderRepeatLabel(t: Translate, repeat: ReminderRepeat, days: number[]): string {
  if (repeat === 'daily') return t('device.reminderDaily')
  if (repeat === 'weekdays') return t('device.reminderWeekdays')
  if (repeat === 'monthly') return t('device.reminderMonthly', { days: days.join('、') })
  if (repeat === 'custom') {
    const labels = days
      .filter((day) => day >= 1 && day <= 7)
      .map((day) => t(`device.${DAY_KEYS[day - 1]!}`))
    return labels.length > 0 ? labels.join('、') : t('device.reminderCustom')
  }
  return t('device.reminderOnce')
}
