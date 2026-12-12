import type { BridgeProtocolMap } from '@vois/webview-bridge'

export type FeatureKey = keyof BridgeProtocolMap

export const APP_FEATURES = [
  'close-page',
  'get-page-params',
  'start-location',
  'get-location',
  'get-permissions',
  'write-clipboard',
  'read-clipboard',
  'wechat-app-prepay',
  'ios-app-prepay',
  'open-session',
  'get-feature-support',
  'navigate-to',
] as const satisfies readonly FeatureKey[]
