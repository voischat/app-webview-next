import { looseObject, number, optional, record, safeParse, string, unknown } from 'valibot'
import { isFeatureSimulationEnabled } from '~/composables/useWebviewDebug'
import { APP_FEATURES } from './feature-catalog'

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
