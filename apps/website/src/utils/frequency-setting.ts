import {
  getDeviceFenceAlertMode,
  getDeviceTrackMode,
  setDeviceFenceAlertMode,
  setDeviceTrackMode,
  type Frequency,
} from '~/api/device'

export interface FrequencySettingConfig {
  cacheKey: string[]
  ariaLabelKey: string
  updatedKey: string
  options: { value: Frequency; labelKey: string }[]
  load: (deviceId: number) => Promise<Frequency>
  save: (deviceId: number, value: Frequency) => Promise<void>
}

export const TRACK_FREQUENCY_SETTING = {
  cacheKey: ['device-management', 'device', 'track-mode'],
  ariaLabelKey: 'device.trackSetting',
  updatedKey: 'device.trackSettingUpdated',
  options: [
    { value: 'off', labelKey: 'device.frequencyOff' },
    { value: 'low', labelKey: 'device.frequencyLow' },
    { value: 'mid', labelKey: 'device.frequencyMid' },
    { value: 'high', labelKey: 'device.frequencyHigh' },
  ],
  load: getDeviceTrackMode,
  save: setDeviceTrackMode,
} satisfies FrequencySettingConfig

export const FENCE_ALERT_LABELS = {
  off: 'device.fenceAlertOff',
  low: 'device.fenceAlertLow',
  mid: 'device.fenceAlertMid',
  high: 'device.fenceAlertHigh',
} as const satisfies Record<Frequency, string>

export const FENCE_ALERT_SETTING = {
  cacheKey: ['device-management', 'device', 'fence-mode'],
  ariaLabelKey: 'device.fenceAlertSetting',
  updatedKey: 'device.fenceAlertUpdated',
  options: [
    { value: 'off', labelKey: FENCE_ALERT_LABELS.off },
    { value: 'low', labelKey: FENCE_ALERT_LABELS.low },
    { value: 'mid', labelKey: FENCE_ALERT_LABELS.mid },
    { value: 'high', labelKey: FENCE_ALERT_LABELS.high },
  ],
  load: getDeviceFenceAlertMode,
  save: setDeviceFenceAlertMode,
} satisfies FrequencySettingConfig
