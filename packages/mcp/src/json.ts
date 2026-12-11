import * as v from 'valibot'

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue }

export type JsonObject = { [key: string]: JsonValue }

type IssueLike = v.BaseIssue<unknown>

export const JsonValueSchema: v.GenericSchema<JsonValue> = v.lazy(() =>
  v.union([
    v.string(),
    v.number(),
    v.boolean(),
    v.null(),
    v.array(v.lazy(() => JsonValueSchema)),
    v.record(
      v.string(),
      v.lazy(() => JsonValueSchema),
    ),
  ]),
)

export function parseJson(text: string): JsonValue | undefined {
  try {
    const decoded = v.safeParse(JsonValueSchema, JSON.parse(text))
    return decoded.success ? decoded.output : undefined
  } catch {
    return undefined
  }
}

export function decodeField<T>(
  schema: v.GenericSchema<T>,
  value: JsonValue | undefined,
): T | undefined {
  if (value === undefined) return undefined
  const decoded = v.safeParse(schema, value)
  return decoded.success ? decoded.output : undefined
}

export function asJsonObject(value: JsonValue | undefined): JsonObject | undefined {
  if (value === undefined || value === null || Array.isArray(value)) return undefined
  return decodeField(v.record(v.string(), JsonValueSchema), value)
}

export function readString(source: JsonObject, key: string): string | undefined {
  return decodeField(v.string(), source[key])
}

export function readNumber(source: JsonObject, key: string): number | undefined {
  return decodeField(v.number(), source[key])
}

export function readValue(source: JsonObject, key: string): JsonValue | undefined {
  return source[key]
}

export function describeIssues(issues: readonly IssueLike[]): string {
  return issues
    .slice(0, 3)
    .map((issue) => {
      const where = issue.path?.map((item) => String(item.key)).join('.')
      return `${where === undefined || where === '' ? 'value' : where}: ${issue.message}`
    })
    .join('; ')
}
