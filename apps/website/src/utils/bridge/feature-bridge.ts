import { isSupportBridge, type BridgeFn, type BridgeProtocolMap } from '@vois/webview-bridge'
import { shallowRef } from 'vue'
import { boolean, number, object, optional, record, safeParse, string } from 'valibot'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'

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

export const APP_FEATURES = ['open-session', 'navigate-to'] as const satisfies readonly FeatureKey[]

export type FeatureState = boolean | 'unknown'

export interface FeatureSupport {
  probe: () => Promise<void>
  supported: (key: FeatureKey) => FeatureState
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

function readFeatures(answer: NativeFeatureAnswer): Record<string, boolean> | undefined {
  const decoded = safeParse(answerSchema, answer)
  if (!decoded.success) return undefined
  const { errcode, data } = decoded.output
  if (errcode !== 0 || !data?.features) return undefined
  return data.features
}

async function queryFeatures(
  source: NativeFeatureSource,
): Promise<Partial<Record<FeatureKey, boolean>> | undefined> {
  const native = await source.whenReady()
  if (!native) return undefined
  const features = readFeatures(
    await native.request('get-feature-support', { features: APP_FEATURES }),
  )
  if (!features) return undefined
  const state: Partial<Record<FeatureKey, boolean>> = {}
  for (const key of APP_FEATURES) state[key] = features[key] === true
  return state
}

export function createFeatureSupport(
  source: NativeFeatureSource,
  timeoutMs: number = FEATURE_TIMEOUT_MS,
): FeatureSupport {
  const state = shallowRef<Partial<Record<FeatureKey, boolean>>>({})
  let pending: Promise<void> | undefined

  async function run(): Promise<void> {
    if (!source.supported()) return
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
  }
}

const nativeFeatureSupport = createFeatureSupport({
  supported: isSupportBridge,
  whenReady: whenWebviewBridge,
})

export const probeFeatureSupport = nativeFeatureSupport.probe

export const featureSupported = nativeFeatureSupport.supported
