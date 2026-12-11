import type { JsonObject, JsonValue } from './json.ts'
import { asJsonObject, decodeField } from './json.ts'
import * as v from 'valibot'

export const REDACTED = '[redacted]'

const SENSITIVE_KEYS = new Set([
  'access-token',
  'access_token',
  'accesstoken',
  'authorization',
  'password',
  'secret',
  'token',
])

const SENSITIVE_QUERY_PARAMS = new Set(['access-token', 'access_token', 'password', 'token'])

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEYS.has(key.toLowerCase())
}

function redactUrlText(text: string): string {
  try {
    const url = new URL(text)
    let changed = false
    for (const name of Array.from(url.searchParams.keys())) {
      if (SENSITIVE_QUERY_PARAMS.has(name.toLowerCase())) {
        url.searchParams.set(name, REDACTED)
        changed = true
      }
    }
    return changed ? url.toString() : text
  } catch {
    const queryStart = text.indexOf('?')
    if (queryStart === -1) return text
    const params = new URLSearchParams(text.slice(queryStart + 1))
    let changed = false
    for (const name of Array.from(params.keys())) {
      if (SENSITIVE_QUERY_PARAMS.has(name.toLowerCase())) {
        params.set(name, REDACTED)
        changed = true
      }
    }
    return changed ? `${text.slice(0, queryStart)}?${params.toString()}` : text
  }
}

function redactObject(object: JsonObject): JsonObject {
  const copy: JsonObject = {}
  for (const [key, item] of Object.entries(object)) {
    copy[key] = isSensitiveKey(key) ? REDACTED : redactJson(item)
  }
  return copy
}

export function redactJson(value: JsonValue): JsonValue {
  const text = decodeField(v.string(), value)
  if (text !== undefined) return redactUrlText(text)
  if (Array.isArray(value)) return value.map((item) => redactJson(item))
  const object = asJsonObject(value)
  return object === undefined ? value : redactObject(object)
}

export function redactText(value: JsonValue | undefined): string {
  if (value === undefined) return ''
  const text = decodeField(v.string(), value)
  if (text !== undefined) return redactUrlText(text)
  return JSON.stringify(redactJson(value))
}
