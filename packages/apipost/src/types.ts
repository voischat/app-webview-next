/** One documented field: key, type, description, and required flag (1 or 0). */
export type ApiParam = [key: string, type: string, description: string, required: 0 | 1]

/** Any JSON-representable value; body examples decode into this. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue }

/** Request sections kept in the snapshot; empty sections are omitted. */
export interface ApiRequest {
  query?: ApiParam[]
  body?: ApiParam[]
  /**
   * The request body example as a JSON value, key-sorted; a body that does not
   * parse stays as its trimmed text.
   */
  bodyExample?: JsonValue
  header?: ApiParam[]
  restful?: ApiParam[]
}

/** One endpoint, keyed elsewhere as `METHOD /path`. */
export interface ApiEndpoint {
  name: string
  description?: string
  request?: ApiRequest
  /** Example name to response fields; empty examples are omitted. */
  responses?: Record<string, ApiParam[]>
}

/** Rows the shares repeat on every endpoint and the projection removes. */
export interface ApiShared {
  auth: string[]
  envelope: string[]
}

/** A committed snapshot of one ApiPost share. */
export interface ApiSnapshot {
  /** Share URL: https://docs.apipost.net/docs/detail/<issueId>. */
  source: string
  issueId: string
  shared: ApiShared
  /** Endpoint key to endpoint. */
  endpoints: Record<string, ApiEndpoint>
}

/** Raw field row as the ApiPost details response carries it. */
export interface RawParam {
  key?: string
  field_type?: string
  description?: string
  not_null?: number
  schema?: {
    type?: string
  }
}

/** Raw response example: the name sits on `expect`, the fields on `raw_parameter`. */
export interface RawExample {
  expect?: {
    name?: string
  }
  raw_parameter?: RawParam[]
}

/** Raw request sections; each wraps its fields in `parameter` except the body. */
export interface RawRequest {
  query?: {
    parameter?: RawParam[]
  }
  body?: {
    mode?: string
    raw?: string
    raw_parameter?: RawParam[]
  }
  header?: {
    parameter?: RawParam[]
  }
  restful?: {
    parameter?: RawParam[]
  }
}

/** Raw API item from `/doc/details`. */
export interface RawApiItem {
  target_type?: string
  target_id?: string
  url?: string
  name?: string
  method?: string
  description?: string
  request?: RawRequest
  response?: {
    example?: RawExample[]
  }
}

/** Raw item from `/doc/preview`; only identity and type matter. */
export interface RawTreeItem {
  target_type?: string
  target_id?: string
  url?: string
}

/** `/doc/preview` payload. */
export interface RawTree {
  list?: RawTreeItem[]
}

/** `/doc/details` payload. */
export interface RawDetails {
  list?: RawApiItem[]
}

/** ApiPost wraps every answer in this envelope; `code` 0 means success. */
export interface ApiEnvelope<Data> {
  code?: number
  msg?: string
  data?: Data
}
