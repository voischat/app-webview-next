import {
  isAndroid,
  isIOS,
  isSupportBridge,
  type BridgeFn,
  type BridgeProtocolMap,
} from '@vois/webview-bridge'
import { shallowRef } from 'vue'
import { boolean, number, object, optional, record, safeParse, string } from 'valibot'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { isWebviewDebug } from '~/composables/useWebviewDebug'

const FEATURE_TIMEOUT_MS = 5_000

declare module '@vois/webview-bridge' {
  interface BridgeProtocolMap {
    'get-feature-support': BridgeFn<
      { features?: readonly string[] },
      { errcode: number; errmsg: string; data?: { features?: Record<string, boolean> } }
    >
  }
}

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

export type FeatureState = boolean | 'unknown'

export type FeatureMode = 'native' | 'simulated'

export interface FeatureStateMap {
  [key: string]: boolean
}

export interface FeatureSupport {
  probe: () => Promise<void>
  supported: (key: FeatureKey) => FeatureState
  mode: () => FeatureMode
  state: () => Readonly<FeatureStateMap>
}

export interface NativeFeatureAnswer {
  errcode?: number
  errmsg?: string
  data?: { features?: Record<string, boolean> }
  success?: boolean
  message?: string
}

export interface FeatureBridge {
  request: (
    type: 'get-feature-support',
    data: { features?: readonly string[] },
  ) => Promise<NativeFeatureAnswer>
}

export interface NativeFeatureSource {
  supported: () => boolean
  whenReady: () => Promise<FeatureBridge | undefined>
}

const answerSchema = object({
  errcode: optional(number()),
  errmsg: optional(string()),
  success: optional(boolean()),
  message: optional(string()),
  data: optional(object({ features: optional(record(string(), boolean())) })),
})

function readFeatures(answer: NativeFeatureAnswer): FeatureStateMap | undefined {
  const decoded = safeParse(answerSchema, answer)
  if (!decoded.success) return undefined
  const { errcode, data } = decoded.output
  if (errcode !== 0 || !data?.features) return undefined
  return data.features
}

function detectFeatureMode(): FeatureMode {
  if (isAndroid() || isIOS()) return isWebviewDebug() ? 'simulated' : 'native'
  return 'simulated'
}

function simulatedFeatureState(): FeatureStateMap {
  const state: FeatureStateMap = {}
  for (const key of APP_FEATURES) state[key] = true
  return state
}

async function queryFeatures(source: NativeFeatureSource): Promise<FeatureStateMap | undefined> {
  const native = await source.whenReady()
  if (!native) return undefined
  const features = readFeatures(
    await native.request('get-feature-support', { features: APP_FEATURES }),
  )
  if (!features) return undefined
  const state: FeatureStateMap = {}
  for (const key of APP_FEATURES) state[key] = features[key] === true
  for (const key of Object.keys(features)) if (!(key in state)) state[key] = features[key]
  return state
}

export function createFeatureSupport(
  source: NativeFeatureSource,
  timeoutMs: number = FEATURE_TIMEOUT_MS,
): FeatureSupport {
  const mode = detectFeatureMode()
  const state = shallowRef<FeatureStateMap>(mode === 'simulated' ? simulatedFeatureState() : {})
  let pending: Promise<void> | undefined

  async function run(): Promise<void> {
    if (mode === 'simulated' || !source.supported()) return
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        queryFeatures(source),
        new Promise<undefined>((resolve) => {
          timer = setTimeout(() => resolve(undefined), timeoutMs)
        }),
      ])
      if (result) state.value = result
    } catch {
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    probe: () => {
      pending ??= run()
      return pending
    },
    supported: (key) => state.value[key] ?? 'unknown',
    mode: () => mode,
    state: () => state.value,
  }
}

let nativeFeatureSupport: FeatureSupport | undefined

function featureSupport(): FeatureSupport {
  nativeFeatureSupport ??= createFeatureSupport({
    supported: isSupportBridge,
    whenReady: whenWebviewBridge,
  })
  return nativeFeatureSupport
}

export const probeFeatureSupport = () => featureSupport().probe

export const featureSupported = (key: FeatureKey) => featureSupport().supported(key)

export const featureMode = () => featureSupport().mode()

export const featureState = () => featureSupport().state()
