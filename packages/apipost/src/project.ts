import * as v from 'valibot'
import { AUTH_KEYS, ENVELOPE_KEYS } from './sources.ts'
import type {
  ApiEndpoint,
  ApiParam,
  ApiRequest,
  ApiShared,
  RawApiItem,
  RawExample,
  RawParam,
  RawRequest,
} from './types.ts'

const AUTH = new Set(AUTH_KEYS)
const ENVELOPE = new Set(ENVELOPE_KEYS)
const KEEP_ALL: ReadonlySet<string> = new Set()

/** What one share projects to: endpoints plus the rows the projection dropped. */
export interface ProjectedShare {
  endpoints: Record<string, ApiEndpoint>
  shared: ApiShared
}

/** Code-point comparison, so output order never depends on the machine locale. */
export function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Contract identity is method plus pathname; origins, queries, and hashes drop. */
export function endpointKey(item: RawApiItem): string {
  const method = String(item.method ?? '').toUpperCase()
  return `${method} ${pathnameOf(String(item.url ?? ''))}`
}

/**
 * Projects `/doc/details` items into the compact endpoint map. ApiPost can list
 * two targets with the same method and path (the account share does); the map
 * keeps both, sorting the colliding group by name and giving later targets a
 * ` #2`, ` #3` suffix so every documented target survives.
 */
export function projectShare(items: RawApiItem[]): ProjectedShare {
  const groups = new Map<string, RawApiItem[]>()
  for (const item of items) {
    const url = item.url?.trim() ?? ''
    if (item.target_type !== 'api' || url === '') continue
    const key = endpointKey(item)
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [item])
    else group.push(item)
  }

  const unsorted: Record<string, ApiEndpoint> = {}
  for (const [key, group] of groups) {
    group.sort((a, b) => compareKeys(String(a.name ?? ''), String(b.name ?? '')))
    for (const [index, item] of group.entries()) {
      const assigned = index === 0 ? key : `${key} #${index + 1}`
      unsorted[assigned] = projectEndpoint(item)
    }
  }

  const endpoints: Record<string, ApiEndpoint> = {}
  for (const key of Object.keys(unsorted).sort(compareKeys)) {
    endpoints[key] = unsorted[key]
  }

  return {
    endpoints,
    shared: { auth: [...AUTH_KEYS], envelope: [...ENVELOPE_KEYS] },
  }
}

function pathnameOf(url: string): string {
  const text = url.trim()
  try {
    return new URL(text).pathname || '/'
  } catch {
    // Relative URLs have no origin to parse; strip the query and hash by hand.
    return text.split('?')[0].split('#')[0] || '/'
  }
}

function projectEndpoint(item: RawApiItem): ApiEndpoint {
  const endpoint: ApiEndpoint = { name: String(item.name ?? '') }

  const description = String(item.description ?? '')
  if (description !== '') endpoint.description = description

  const request = projectRequest(item.request)
  if (request !== undefined) endpoint.request = request

  const responses = projectResponses(item.response?.example)
  if (responses !== undefined) endpoint.responses = responses

  return endpoint
}

function projectRequest(request: RawRequest | undefined): ApiRequest | undefined {
  if (request === undefined) return undefined

  const projected: ApiRequest = {}
  const query = projectParams(request.query?.parameter, AUTH)
  const body = projectParams(request.body?.raw_parameter, KEEP_ALL)
  const bodyExample = projectBodyExample(request.body?.raw)
  const header = projectParams(request.header?.parameter, KEEP_ALL)
  const restful = projectParams(request.restful?.parameter, KEEP_ALL)

  if (query.length > 0) projected.query = query
  if (body.length > 0) projected.body = body
  if (bodyExample !== undefined) projected.bodyExample = bodyExample
  if (header.length > 0) projected.header = header
  if (restful.length > 0) projected.restful = restful

  return Object.keys(projected).length > 0 ? projected : undefined
}

/** Any JSON-representable value; body examples parse into this. */
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/** Schema for any JSON value; arrays come before records so they stay distinct. */
const JsonValueSchema: v.GenericSchema<JsonValue> = v.lazy(() =>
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

/**
 * ApiPost often carries only a raw body example and no field table, so the
 * example is the only record of the body's shape. JSONC parses to key-sorted
 * JSON, which keeps diffs stable; anything else stays as its trimmed text.
 */
function projectBodyExample(raw: string | undefined): string | undefined {
  const text = (raw ?? '').trim()
  if (text === '') return undefined

  const parsed = parseJsonc(text)
  if (parsed === undefined) return text
  return JSON.stringify(sortJson(parsed), null, 2)
}

/** Decodes JSONC text; returns `undefined` instead of throwing on malformed input. */
function parseJsonc(text: string): JsonValue | undefined {
  try {
    const decoded = v.safeParse(JsonValueSchema, JSON.parse(stripJsonc(text)))
    return decoded.success ? decoded.output : undefined
  } catch {
    return undefined
  }
}

/** Removes `//` and block comments and trailing commas outside strings. */
function stripJsonc(text: string): string {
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

function sortJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortJson)

  const decoded = v.safeParse(JsonObjectSchema, value)
  if (!decoded.success) return value

  const sorted: { [key: string]: JsonValue } = {}
  for (const key of Object.keys(decoded.output).sort(compareKeys)) {
    sorted[key] = sortJson(decoded.output[key])
  }
  return sorted
}

function projectResponses(
  examples: RawExample[] | undefined,
): Record<string, ApiParam[]> | undefined {
  const entries = (examples ?? [])
    .map((example) => ({
      name: String(example.expect?.name || 'default'),
      fields: projectResponseParams(example.raw_parameter),
    }))
    .filter((entry) => entry.fields.length > 0)
    .sort((a, b) => compareKeys(a.name, b.name))

  if (entries.length === 0) return undefined

  const responses: Record<string, ApiParam[]> = {}
  for (const entry of entries) responses[entry.name] = entry.fields
  return responses
}

/** Drops the envelope rows, then strips the `data.` prefix inside the payload. */
function projectResponseParams(params: RawParam[] | undefined): ApiParam[] {
  const fields = projectParams(params, ENVELOPE).map((param): ApiParam => [
    stripDataPrefix(param[0]),
    param[1],
    param[2],
    param[3],
  ])
  return fields.filter((param) => param[0] !== '').sort((a, b) => compareKeys(a[0], b[0]))
}

function stripDataPrefix(key: string): string {
  return key.startsWith('data.') ? key.slice('data.'.length) : key
}

function projectParams(params: RawParam[] | undefined, drop: ReadonlySet<string>): ApiParam[] {
  const projected: ApiParam[] = []
  for (const param of params ?? []) {
    const key = String(param.key ?? '').trim()
    if (key === '' || drop.has(key)) continue
    projected.push([
      key,
      param.field_type || param.schema?.type || '',
      param.description ?? '',
      Number(param.not_null) === 1 ? 1 : 0,
    ])
  }
  return projected.sort((a, b) => compareKeys(a[0], b[0]))
}
