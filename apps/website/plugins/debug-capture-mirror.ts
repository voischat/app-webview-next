import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { dirname, join } from 'node:path'
import type { Connect, Plugin } from 'vite-plus'
import { worktreeSlug } from '../scripts/diag-core.mjs'

export { worktreeSlug }

const EVENTS_PATHNAME = '/__debug/events'

export interface ClientIdentity {
  platform: 'ios-webview' | 'android-webview' | 'desktop' | 'unknown'
  engine?: string
  engineVersion?: string
  osVersion?: string
}

export interface DebugSession {
  worktree: string
  branch: string
  commit: string
  host: string
  port: number
  startedAt: number
  client?: ClientIdentity
}

export interface GitIdentity {
  branch: string
  commit: string
}

export function gitIdentity(cwd: string): GitIdentity {
  const run = (args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  try {
    return {
      branch: run(['rev-parse', '--abbrev-ref', 'HEAD']),
      commit: run(['rev-parse', 'HEAD']),
    }
  } catch {
    return { branch: 'unknown', commit: 'unknown' }
  }
}

export function mirrorRootDir(): string {
  return process.env.VOIS_DEBUG_MIRROR_DIR || join(homedir(), '.vois', 'webview-debug')
}

export function parseUserAgent(userAgent: string): ClientIdentity {
  const ios = /\bCPU iPhone OS (\d+(?:_\d+)*)\b/.exec(userAgent)
  if (ios !== null) {
    const webkit = /AppleWebKit\/([\d.]+)/.exec(userAgent)
    return {
      platform: 'ios-webview',
      engine: 'webkit',
      engineVersion: webkit === null ? '' : webkit[1],
      osVersion: ios[1].replaceAll('_', '.'),
    }
  }
  const android = /\bAndroid (\d+)\b/.exec(userAgent)
  if (android !== null) {
    const chrome = /Chrome\/(\d+)/.exec(userAgent)
    return {
      platform: 'android-webview',
      engine: 'chrome',
      engineVersion: chrome === null ? '' : chrome[1],
      osVersion: android[1],
    }
  }
  const desktopChrome = /Chrome\/(\d+)/.exec(userAgent)
  if (desktopChrome !== null && !userAgent.includes('Mobile')) {
    const os = /\b(?:Mac OS X (\d+[._]\d+(?:[._]\d+)*)|Windows NT (\d+\.\d+))\b/.exec(userAgent)
    const osVersion = os === null ? '' : (os[1] ?? os[2] ?? '').replaceAll('_', '.')
    return {
      platform: 'desktop',
      engine: 'chrome',
      engineVersion: desktopChrome[1],
      osVersion,
    }
  }
  return { platform: 'unknown' }
}

export function enrichLine(line: string, session: DebugSession): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return null
  }
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- JSON.parse hands back unknown; this is the boundary check.
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  // SAFETY: the checks above prove parsed is a JSON object, so each field read below is a JSON value when present.
  const event = parsed as { type?: unknown; userAgent?: unknown; receivedAt?: unknown }
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- the client payload arrives as raw JSON from the page; userAgent is read only as a string here.
  if (event.type === 'client' && typeof event.userAgent === 'string') {
    session.client = parseUserAgent(event.userAgent)
  }
  return JSON.stringify(
    Object.assign({}, event, {
      session,
      receivedAt: event.receivedAt ?? Date.now(),
    }),
  )
}

interface MirrorServer {
  config: { root?: string; server?: { port?: number } }
  httpServer?: {
    once(event: string, listener: () => void): void
    address(): { port: number } | string | null
  } | null
}

export function startSession(server: MirrorServer): DebugSession {
  const root = server.config.root || process.cwd()
  const { branch, commit } = gitIdentity(root)
  const session: DebugSession = {
    worktree: worktreeSlug(root),
    branch,
    commit,
    host: hostname(),
    port: server.config.server?.port ?? 0,
    startedAt: Date.now(),
  }
  server.httpServer?.once('listening', () => {
    // SAFETY: these dev servers always listen on TCP, so the post-listening address() result is an AddressInfo; the string form exists only for Unix-socket listeners.
    const address = server.httpServer?.address() as { port?: number } | null
    if (address?.port !== undefined) session.port = address.port
  })
  return session
}

export function mirrorMiddleware(
  storeFile: string,
  session: DebugSession,
): Connect.NextHandleFunction {
  let warnedStoreFailure = false
  const write = (body: string) => {
    try {
      const lines: string[] = []
      for (const line of body.split('\n')) {
        const enriched = enrichLine(line, session)
        if (enriched !== null) lines.push(enriched)
      }
      if (lines.length === 0) return
      mkdirSync(dirname(storeFile), { recursive: true })
      appendFileSync(storeFile, `${lines.join('\n')}\n`)
    } catch (error) {
      if (!warnedStoreFailure) {
        warnedStoreFailure = true
        console.warn(
          `[vois-debug-capture-mirror] store write failed, diag events will not be mirrored: ${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }
  }
  return (request, _response, next) => {
    if (request.method === 'POST') {
      const pathname = new URL(request.url || '/', 'http://localhost').pathname
      if (pathname === EVENTS_PATHNAME) {
        const chunks: Buffer[] = []
        request.on('data', (chunk: Buffer) => chunks.push(chunk))
        request.on('end', () => write(Buffer.concat(chunks).toString('utf8')))
        request.on('error', () => {})
      }
    }
    next()
  }
}

export function debugCaptureMirror(options: { preview: boolean }): Plugin {
  let enabled = false
  let storeFile = ''

  return {
    name: 'vois-debug-capture-mirror',
    enforce: 'pre',
    config(_config, environment) {
      enabled =
        environment.command === 'serve' && (!environment.isPreview || options.preview === true)
      if (!enabled) return
      const root = _config.root || process.cwd()
      storeFile = join(mirrorRootDir(), worktreeSlug(root), 'events.jsonl')
    },
    configureServer(server) {
      if (!enabled) return
      server.middlewares.use(mirrorMiddleware(storeFile, startSession(server)))
    },
    configurePreviewServer(server) {
      if (!enabled) return
      server.middlewares.use(mirrorMiddleware(storeFile, startSession(server)))
    },
  }
}
