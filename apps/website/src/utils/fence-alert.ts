import type { Frequency } from '~/api/device'

export const FENCE_ALERT_LABELS = {
  off: 'device.fenceAlertOff',
  low: 'device.fenceAlertLow',
  mid: 'device.fenceAlertMid',
  high: 'device.fenceAlertHigh',
} as const satisfies Record<Frequency, string>

export const FENCE_ALERT_MODES: readonly Frequency[] = ['off', 'low', 'mid', 'high']
