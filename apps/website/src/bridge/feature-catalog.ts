import type { BridgeProtocolMap } from '@vois/webview-bridge'

export const APP_FEATURES = [
  'ios-app-prepay',
  'open-session',
  'get-feature-support',
  'navigate-to',
] as const satisfies readonly (keyof BridgeProtocolMap)[]

export type FeatureKey = (typeof APP_FEATURES)[number]
