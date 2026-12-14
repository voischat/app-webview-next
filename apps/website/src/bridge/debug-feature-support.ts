import { looseObject, number, optional, record, safeParse, string, unknown } from 'valibot'
import { isFeatureSimulationEnabled } from '~/composables/useWebviewDebug'
import { setFeatureOverride } from './feature-bridge'
import { APP_FEATURES } from './feature-catalog'

const FEATURE_OVERRIDES_KEY = 'vois-feature-overrides'

const simulatedFeatures: Record<string, boolean> = Object.fromEntries(
  APP_FEATURES.map((key) => [key, true]),
)

const answerSchema = looseObject({ errcode: optional(number()) })

const dataRecordSchema = record(string(), unknown())

export function mergeDebugFeatureAnswer<Answer>(response: Answer): Answer {
  if (!isFeatureSimulationEnabled()) return response

  const decoded = safeParse(answerSchema, response)
  if (!decoded.success || decoded.output.errcode !== 0) return response

  const source = decoded.output
  const nested = Array.isArray(source.data) ? undefined : safeParse(dataRecordSchema, source.data)
  const existing = nested?.success ? nested.output : {}
  if ('features' in existing) return response

  // SAFETY: the debug bridge's own answer object with `features` re-merged; the
  // generic keeps the caller's protocol type, and only `data` was rebuilt.
  return { ...source, data: { ...existing, features: simulatedFeatures } } as Answer
}

const featureOverridesSchema = record(string(), unknown())

export function loadStoredFeatureOverrides() {
  try {
    const raw = localStorage.getItem(FEATURE_OVERRIDES_KEY)
    if (!raw) return {}
    const decoded = safeParse(featureOverridesSchema, JSON.parse(raw))
    if (!decoded.success) return {}
    const entries: [string, boolean][] = APP_FEATURES.flatMap((key) => {
      const value = decoded.output[key]
      return value === true || value === false ? [[key, value]] : []
    })
    return Object.fromEntries(entries)
  } catch {
    return {}
  }
}

export function storeFeatureOverride(key: string, value: boolean | null): void {
  try {
    const stored = { ...loadStoredFeatureOverrides() }
    if (value === null) delete stored[key]
    else stored[key] = value
    localStorage.setItem(FEATURE_OVERRIDES_KEY, JSON.stringify(stored))
  } catch {}
}

export function setDebugFeatureOverride(key: string, value: boolean | null): void {
  storeFeatureOverride(key, value)
  setFeatureOverride(key, value)
}
