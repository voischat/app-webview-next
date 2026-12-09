import * as v from 'valibot'
import type { JsonValue } from './types.ts'

/** Schema for any JSON value; arrays come before records so they stay distinct. */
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

const JsonObjectSchema = v.record(v.string(), JsonValueSchema)

/** Decodes JSONC text; returns `undefined` instead of throwing on malformed input. */
export function parseJsonc(text: string): JsonValue | undefined {
  try {
    const decoded = v.safeParse(JsonValueSchema, JSON.parse(stripJsonc(text)))
    return decoded.success ? decoded.output : undefined
  } catch {
    return undefined
  }
}

/** Recursively sorts object keys so equal examples serialize identically. */
export function sortJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortJson)
  if (!isJsonObject(value)) return value

  const sorted: { [key: string]: JsonValue } = {}
  for (const key of Object.keys(value).sort(compareKeys)) sorted[key] = sortJson(value[key])
  return sorted
}

/** Narrows a JSON value to a plain object; arrays, null, and primitives fail. */
export function isJsonObject(value: JsonValue): value is { [key: string]: JsonValue } {
  return v.safeParse(JsonObjectSchema, value).success
}

/** Code-point comparison, so output order never depends on the machine locale. */
function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Removes `//` and block comments and trailing commas outside strings. */
function stripJsonc(text: string): string {
  return removeTrailingCommas(stripComments(text))
}

/** Removes `//` and block comments, leaving string contents untouched. */
function stripComments(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (inString) {
      out += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      out += char
      continue
    }
    if (char === '/' && text[index + 1] === '/') {
      while (index < text.length && text[index] !== '\n') index++
      out += '\n'
      continue
    }
    if (char === '/' && text[index + 1] === '*') {
      index += 2
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index++
      index++
      continue
    }
    out += char
  }
  return out
}

/** Removes commas that precede `}` or `]` outside strings. */
function removeTrailingCommas(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (inString) {
      out += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      out += char
      continue
    }
    if (char === ',' && isTrailingComma(text, index)) continue
    out += char
  }
  return out
}

/** True when only whitespace separates the comma at `index` from `}` or `]`. */
function isTrailingComma(text: string, index: number): boolean {
  for (let next = index + 1; next < text.length; next++) {
    const char = text[next]
    if (char === ' ' || char === '\t' || char === '\n' || char === '\r') continue
    return char === '}' || char === ']'
  }
  return false
}
