import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export interface DebugCredentials {
  account: string
  password: string
  countryCode: string
}

export interface ResolvedConfig {
  ports: number[]
  eventsFile: string
  apiBase: string
  appId: string | undefined
  appKey: string | undefined
  fixedAccount: DebugCredentials
}

export interface CliOverrides {
  ports?: number[]
  eventsFile?: string
}

export const DEFAULT_PORTS = [3021, 5173, 8080]

export const LOCAL_CAPTURE_SUBPATH = join('.tmp', 'vois-webview-debug', 'events.jsonl')

export const DEFAULT_API_BASE = 'https://api.voischat.cn'

const FIXED_ACCOUNT: DebugCredentials = {
  account: '16675441248',
  password: '30215594',
  countryCode: '86',
}

export function parseEnvFile(text: string): Map<string, string> {
  const values = new Map<string, string>()
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const separator = trimmed.indexOf('=')
    if (separator <= 0) continue
    values.set(trimmed.slice(0, separator).trim(), trimmed.slice(separator + 1).trim())
  }
  return values
}

export function findRepoRoot(startDir: string): string | undefined {
  let current = resolve(startDir)
  while (true) {
    if (readFileIfPresent(join(current, 'pnpm-workspace.yaml')) !== undefined) return current
    const parent = resolve(current, '..')
    if (parent === current) return undefined
    current = parent
  }
}

function readFileIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

export function resolveConfig(
  env: NodeJS.ProcessEnv,
  overrides: CliOverrides = {},
  voisEnvPath: string = join(homedir(), '.vois', '.env'),
): ResolvedConfig {
  const envFile = parseEnvFile(readFileIfPresent(voisEnvPath) ?? '')
  const ports = overrides.ports?.length
    ? overrides.ports
    : (readPortList(env.VOIS_DEBUG_PORTS) ?? DEFAULT_PORTS)
  const eventsFile = overrides.eventsFile ?? env.VOIS_DEBUG_EVENTS_FILE ?? defaultEventsFile()

  return {
    ports,
    eventsFile,
    apiBase:
      firstSet(env.VITE_API_TARGET, envFile.get('VITE_API_TARGET'), env.VOIS_API_BASE) ??
      DEFAULT_API_BASE,
    appId: env.VOIS_APP_ID ?? env.VITE_APP_ID ?? envFile.get('VITE_APP_ID'),
    appKey: env.VOIS_APP_KEY ?? env.VITE_APP_KEY ?? envFile.get('VITE_APP_KEY'),
    fixedAccount: {
      account: env.VOIS_DEBUG_ACCOUNT ?? FIXED_ACCOUNT.account,
      password: env.VOIS_DEBUG_PASSWORD ?? FIXED_ACCOUNT.password,
      countryCode: env.VOIS_DEBUG_COUNTRY_CODE ?? FIXED_ACCOUNT.countryCode,
    },
  }
}

function firstSet(...candidates: (string | undefined)[]): string | undefined {
  return candidates.find((value) => value !== undefined && value !== '')
}

function readPortList(raw: string | undefined): number[] | undefined {
  if (raw === undefined) return undefined
  const ports = raw
    .split(',')
    .map((piece) => Number.parseInt(piece.trim(), 10))
    .filter((port) => Number.isInteger(port) && port > 0 && port < 65536)
  return ports.length > 0 ? ports : undefined
}

function defaultEventsFile(): string {
  const here = findRepoRoot(import.meta.dirname ?? '.')
  return here === undefined ? '' : join(here, 'apps', 'website', LOCAL_CAPTURE_SUBPATH)
}
