import { readFileSync } from 'node:fs'
import * as v from 'valibot'
import type { JsonObject, JsonValue } from './json.ts'
import { asJsonObject, decodeField, readNumber, readString, readValue } from './json.ts'
import type { DebugCredentials, ResolvedConfig } from './config.ts'
import type { DebugServerStatus, FetchLike } from './debug-server.ts'
import { loginDebugAccount, probeDebugServer, readDebugSession } from './debug-server.ts'
import {
  agreeUiCapture,
  bridgeTimeline,
  countByType,
  DEBUG_EVENT_TYPES,
  formatAgreement,
  formatBridgeSummary,
  formatBridgeTimeline,
  formatDebugEvent,
  readEventsFile,
  selectEvents,
  summarizeBridge,
  truncateText,
} from './events.ts'
import type { DebugEvent } from './events.ts'
import { redactJson, redactText } from './redact.ts'
import { callVoisApi } from './api.ts'
import type { McpTool } from './mcp.ts'
import { textResult } from './mcp.ts'

const START_HINT = [
  'No debug server answered. Start one as a background process with:',
  '  cd apps/website && vp dev --host --port 3021',
  'or for the production artifact:',
  '  vp run preview:production',
].join('\n')

const SIGNING_PAIR_HINT = [
  'API signing needs the app pair. Set VOIS_APP_ID and VOIS_APP_KEY, or put',
  'VITE_APP_ID and VITE_APP_KEY in ~/.vois/.env, then reconnect this server.',
].join('\n')

function readObjectArg(args: Record<string, JsonValue>, key: string): JsonObject | undefined {
  return asJsonObject(readValue(args, key))
}

function formatBytes(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`
  return `${(sizeBytes / 1024).toFixed(1)} KB`
}

function formatUptime(startedAt: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - startedAt) / 60_000))
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60}m`
}

async function firstAliveStatus(
  config: ResolvedConfig,
  fetchImpl: FetchLike,
): Promise<DebugServerStatus | null> {
  const statuses = await Promise.all(config.ports.map((port) => probeDebugServer(port, fetchImpl)))
  return statuses.find((status) => status !== null) ?? null
}

export function createDebugTools(config: ResolvedConfig, fetchImpl: FetchLike = fetch): McpTool[] {
  return [
    statusTool(config, fetchImpl),
    eventsTool(config),
    agreementTool(config),
    loginTool(config, fetchImpl),
    tokenTool(config, fetchImpl),
    apiTool(config, fetchImpl),
  ]
}

type CaptureRead = { events: DebugEvent[]; skipped: number } | { error: string }

function readCapture(config: ResolvedConfig): CaptureRead {
  if (config.eventsFile === '') {
    return { error: 'No events file configured. Pass --events-file or run inside the repository.' }
  }
  try {
    return readEventsFile(readFileSync(config.eventsFile, 'utf8'))
  } catch {
    return { error: `events file not found: ${config.eventsFile}\n${START_HINT}` }
  }
}

function statusTool(config: ResolvedConfig, fetchImpl: FetchLike): McpTool {
  return {
    name: 'status',
    description:
      'Probe local WebView debug servers and report the alive ones with captured event counts. Call this first.',
    inputSchema: {
      type: 'object',
      properties: {
        ports: {
          type: 'array',
          items: { type: 'integer' },
          description: 'Ports to probe; defaults to the configured list',
        },
      },
    },
    run: async (args) => {
      const ports = readNumberListArg(args, 'ports')
      const candidates = ports && ports.length > 0 ? ports : config.ports
      const statuses = await Promise.all(
        candidates.map((port) => probeDebugServer(port, fetchImpl)),
      )
      const alive = statuses.filter((status): status is DebugServerStatus => status !== null)
      if (alive.length === 0)
        return textResult(`${START_HINT}\nProbed ports: ${candidates.join(', ')}`)

      const lines = alive.map((status) =>
        [
          `port ${status.port}`,
          `${status.count} events (${formatBytes(status.sizeBytes)})`,
          `session started ${new Date(status.sessionStartedAt).toLocaleTimeString('en-GB')}`,
          `up ${formatUptime(status.sessionStartedAt, status.now)}`,
        ].join(', '),
      )
      return textResult(
        [`events file: ${config.eventsFile || '(unknown, pass --events-file)'}`, ...lines].join(
          '\n',
        ),
      )
    },
  }
}

function readNumberListArg(args: Record<string, JsonValue>, key: string): number[] | undefined {
  return decodeField(
    v.pipe(v.array(v.pipe(v.number(), v.integer())), v.minLength(1)),
    readValue(args, key),
  )
}

function eventsTool(config: ResolvedConfig): McpTool {
  return {
    name: 'events',
    description:
      'Read captured page events (lifecycle, network, console, bridge, error) from the debug server. Filter by type or text; output is newest-last and redacted of tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: [...DEBUG_EVENT_TYPES],
          description: 'Only events of this type',
        },
        query: {
          type: 'string',
          description: 'Case-insensitive substring matched against each event',
        },
        limit: {
          type: 'integer',
          description: 'How many of the last matching events to show (default 50, max 200)',
        },
      },
    },
    run: async (args) => {
      const capture = readCapture(config)
      if ('error' in capture) return textResult(capture.error, true)
      const { events, skipped } = capture
      const summary = [...countByType(events).entries()]
        .map(([type, count]) => `${type} ${count}`)
        .join(', ')
      const limit = Math.max(1, Math.trunc(Math.min(readNumber(args, 'limit') ?? 50, 200)))
      const { matched, selected } = selectEvents(events, {
        type: readString(args, 'type'),
        query: readString(args, 'query'),
        limit,
      })

      const header = [
        `${config.eventsFile}: ${events.length} events (${summary || 'empty'})`,
        skipped > 0 ? `${skipped} malformed lines skipped` : undefined,
        `showing last ${selected.length} of ${matched.length} matching`,
      ].filter((line) => line !== undefined)
      const bridge = summarizeBridge(events)
      const bridgeLines = [
        ...formatBridgeSummary(bridge),
        ...(bridge.total > 0
          ? ['bridge timeline:', ...formatBridgeTimeline(bridgeTimeline(events))]
          : []),
      ]
      return textResult([...header, ...bridgeLines, ...selected.map(formatDebugEvent)].join('\n'))
    },
  }
}

function agreementTool(config: ResolvedConfig): McpTool {
  return {
    name: 'agreement',
    description:
      'Check that a value rendered on screen (a device name, an account) agrees with the capture. It agrees when the text appears in a bridge reply or a network response body; credentials are redacted before matching. Use it for the UI and capture agreement proof.',
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Text read from the screen, for example a device name or account number',
        },
      },
      required: ['text'],
    },
    run: async (args) => {
      const text = readString(args, 'text')
      if (text === undefined || text.trim() === '') {
        return textResult(
          'text is required, for example a device name or account shown on screen',
          true,
        )
      }
      const capture = readCapture(config)
      if ('error' in capture) return textResult(capture.error, true)
      const agreement = agreeUiCapture(text, capture.events)
      return textResult(formatAgreement(agreement, capture.events.length))
    },
  }
}

const MAINLAND_MOBILE = /^1[3-9]\d{9}$/

export function countryCodeForAccount(account: string): string | undefined {
  if (account === '') return undefined
  return MAINLAND_MOBILE.test(account) ? '86' : '0'
}

function withCountryCode(
  account: string,
  password: string,
  explicit: string | undefined,
  fallback: string,
): DebugCredentials {
  return {
    account,
    password,
    countryCode: explicit ?? countryCodeForAccount(account) ?? fallback,
  }
}

function loginTool(config: ResolvedConfig, fetchImpl: FetchLike): McpTool {
  return {
    name: 'login',
    description:
      'Sign the debug session in as an account. With no arguments it re-signs the fixed debug account; with account and password it switches to that account. The token endpoint serves the new token on its next read, but a page reads the login-id only once when it loads: reload it to pick the new one up, and a credential session chosen inside the H5 app still overrides the login-id. The token itself is never returned.',
    inputSchema: {
      type: 'object',
      properties: {
        account: {
          type: 'string',
          description: 'Phone number or account name; omit to use the fixed debug account',
        },
        password: {
          type: 'string',
          description: 'Account password; required together with account',
        },
        countryCode: {
          type: 'string',
          description:
            'Phone country code; derived from the account when omitted (86 for a mobile number, 0 for a 微喇号)',
        },
      },
    },
    run: async (args) => {
      const account = readString(args, 'account')
      const password = readString(args, 'password')
      const countryCode = readString(args, 'countryCode')
      if ((account === undefined) !== (password === undefined)) {
        return textResult(
          'Pass account and password together, or neither to re-sign the fixed debug account.',
          true,
        )
      }

      const status = await firstAliveStatus(config, fetchImpl)
      if (status === null) return textResult(START_HINT, true)

      const fixed = config.fixedAccount
      const credentials =
        account !== undefined && password !== undefined
          ? withCountryCode(account, password, countryCode, fixed.countryCode)
          : withCountryCode(fixed.account, fixed.password, countryCode, fixed.countryCode)
      const session = await loginDebugAccount(status.port, credentials, fetchImpl)
      const who =
        session.userId === undefined
          ? 'the account'
          : `userId ${session.userId} (login-id ${session.userId})`
      return textResult(
        `Signed in on port ${status.port} as ${who}. The token endpoint now serves this session.`,
      )
    },
  }
}

function tokenTool(config: ResolvedConfig, fetchImpl: FetchLike): McpTool {
  return {
    name: 'token',
    description:
      'Read the debug session through the server token endpoint and report who it belongs to. The token stays hidden; only its length and fingerprint are shown.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => {
      const status = await firstAliveStatus(config, fetchImpl)
      if (status === null) return textResult(START_HINT, true)
      const session = await readDebugSession(status.port, fetchImpl)
      const fingerprint = (await digestFingerprint(session.token)).slice(0, 8)
      const who = session.userId === undefined ? 'unknown user' : `userId ${session.userId}`
      return textResult(
        `port ${status.port}: token endpoint OK, ${who}, token length ${session.token.length}, sha256 ${fingerprint}`,
      )
    },
  }
}

async function digestFingerprint(token: string): Promise<string> {
  const data = new TextEncoder().encode(token)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function apiTool(config: ResolvedConfig, fetchImpl: FetchLike): McpTool {
  return {
    name: 'api',
    description:
      "Call a /v2 HTTP API with the app's signing and the debug session token, as the WebView itself would. The envelope (errcode/errmsg/data) comes back with token fields redacted; the token itself never appears.",
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'API path starting with /v2' },
        method: { type: 'string', enum: ['GET', 'POST'], description: 'HTTP method, default POST' },
        body: { type: 'object', description: 'JSON request body (POST only)' },
        query: {
          type: 'object',
          additionalProperties: { anyOf: [{ type: 'string' }, { type: 'number' }] },
          description:
            'Extra query parameters; appid, et, sign, and token are reserved and ignored',
        },
      },
      required: ['path'],
    },
    run: async (args) => {
      const path = readString(args, 'path')
      if (path === undefined || path === '')
        return textResult('path is required, for example /v2/subuser/manager-get-all-device', true)
      if (config.appId === undefined || config.appKey === undefined)
        return textResult(SIGNING_PAIR_HINT, true)
      const method = readString(args, 'method') === 'GET' ? 'GET' : 'POST'
      const body = readObjectArg(args, 'body')
      const status = await firstAliveStatus(config, fetchImpl)
      if (status === null) return textResult(START_HINT, true)

      const session = await readDebugSession(status.port, fetchImpl)
      const query = readQueryArg(args)
      const result = await callVoisApi({
        apiBase: config.apiBase,
        path,
        method,
        body: body ?? undefined,
        query,
        appId: config.appId,
        appKey: config.appKey,
        token: session.token,
        fetchImpl,
      })
      const header = `${method} ${config.apiBase}${path.startsWith('/') ? path : `/${path}`} -> HTTP ${result.httpStatus}`
      const payload = result.isJson
        ? JSON.stringify(redactJson(result.body), null, 2)
        : redactText(result.body)
      return textResult(`${header}\n${truncateText(payload, API_OUTPUT_LIMIT)}`)
    },
  }
}

const API_OUTPUT_LIMIT = 12_000

function readQueryArg(
  args: Record<string, JsonValue>,
): Record<string, string | number> | undefined {
  return decodeField(
    v.record(v.string(), v.union([v.string(), v.number()])),
    readObjectArg(args, 'query'),
  )
}
