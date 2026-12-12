import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import type { Connect } from 'vite-plus'
import { expect, test, vi } from 'vite-plus/test'
import {
  enrichLine,
  mirrorMiddleware,
  parseUserAgent,
  startSession,
  worktreeSlug,
} from './debug-capture-mirror.ts'
import type { DebugSession } from './debug-capture-mirror.ts'

const baseSession: DebugSession = {
  worktree: 'wt-abc123',
  branch: 'main',
  commit: 'cafe1234',
  host: 'mac.local',
  port: 3021,
  startedAt: 1700000000000,
}

function runMiddleware(middleware: Connect.NextHandleFunction, body: string): void {
  const next = vi.fn()
  // SAFETY: the middleware never touches the response; an empty stub matches that contract.
  const response = {} as import('node:http').ServerResponse
  // SAFETY: the middleware reads method/url and attaches data/end listeners, all provided here.
  const request = Object.assign(new EventEmitter(), {
    method: 'POST',
    url: '/__debug/events',
  }) as Connect.IncomingMessage
  middleware(request, response, next)
  expect(next).toHaveBeenCalledTimes(1)
  request.emit('data', Buffer.from(body))
  request.emit('end')
}

function tempStore(name: string): string {
  return join(mkdtempSync(join(tmpdir(), 'vois-mirror-')), name)
}

test('worktreeSlug sanitizes the basename and hashes the absolute cwd', () => {
  const slug = worktreeSlug('/tmp/my worktree!x')
  expect(slug).toMatch(/^my-worktree-x-[0-9a-f]{6}$/)
  expect(worktreeSlug('/tmp/my worktree!x')).toBe(slug)
  expect(worktreeSlug('/tmp/other')).not.toBe(slug)
})

test('enrichLine attaches the session, stamps receipt time, and skips malformed lines', () => {
  const stamped = JSON.parse(
    // SAFETY: the input above is valid JSON, so enrichLine cannot return null here.
    enrichLine('{"type":"gesture","gesture":"click"}', baseSession) as string,
  )
  expect(stamped).toMatchObject({ type: 'gesture', gesture: 'click', session: baseSession })
  expect(stamped.receivedAt).toEqual(expect.any(Number))

  const preserved = JSON.parse(
    // SAFETY: the input above is valid JSON, so enrichLine cannot return null here.
    enrichLine('{"type":"error","receivedAt":123}', baseSession) as string,
  )
  expect(preserved.receivedAt).toBe(123)

  expect(enrichLine('not json', baseSession)).toBeNull()
  expect(enrichLine('[1,2]', baseSession)).toBeNull()
  expect(enrichLine('', baseSession)).toBeNull()
})

test('parseUserAgent classifies iOS, Android, and desktop webviews and leaves garbage unknown', () => {
  const ios =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
  expect(parseUserAgent(ios)).toEqual({
    platform: 'ios-webview',
    engine: 'webkit',
    engineVersion: '605.1.15',
    osVersion: '18.1',
  })

  const android =
    'Mozilla/5.0 (Linux; Android 12; M2102J20SG) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/107.0.5304.141 Mobile Safari/537.36'
  expect(parseUserAgent(android)).toEqual({
    platform: 'android-webview',
    engine: 'chrome',
    engineVersion: '107',
    osVersion: '12',
  })

  const desktop =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  expect(parseUserAgent(desktop)).toEqual({
    platform: 'desktop',
    engine: 'chrome',
    engineVersion: '131',
    osVersion: '10.15.7',
  })

  expect(parseUserAgent('totally not a user agent')).toEqual({ platform: 'unknown' })
})

test('a client event stamps the session identity onto every later enriched line', () => {
  const session: DebugSession = { ...baseSession }
  const before = JSON.parse(
    // SAFETY: the input above is valid JSON, so enrichLine cannot return null here.
    enrichLine('{"type":"gesture","gesture":"click"}', session) as string,
  )
  expect(before.session.client).toBeUndefined()

  const clientLine = enrichLine(
    JSON.stringify({
      type: 'client',
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      language: 'zh-CN',
    }),
    session,
  )
  const client = JSON.parse(
    // SAFETY: the input above is valid JSON, so enrichLine cannot return null here.
    clientLine as string,
  )
  expect(client.session.client).toEqual({
    platform: 'ios-webview',
    engine: 'webkit',
    engineVersion: '605.1.15',
    osVersion: '18.1',
  })

  const after = JSON.parse(
    // SAFETY: the input above is valid JSON, so enrichLine cannot return null here.
    enrichLine('{"type":"error","message":"boom"}', session) as string,
  )
  expect(after.session.client).toEqual({
    platform: 'ios-webview',
    engine: 'webkit',
    engineVersion: '605.1.15',
    osVersion: '18.1',
  })
})

test('middleware mirrors POSTed JSONL to the store with session enrichment', () => {
  const storeFile = tempStore('events.jsonl')
  const middleware = mirrorMiddleware(storeFile, baseSession)
  const body = [
    JSON.stringify({ type: 'gesture', gesture: 'click', targetPath: 'button#go' }),
    'not json',
    JSON.stringify({ type: 'error', message: 'boom' }),
  ].join('\n')

  runMiddleware(middleware, body)

  const lines = readFileSync(storeFile, 'utf8').trim().split('\n')
  expect(lines).toHaveLength(2)
  const first = JSON.parse(lines[0]!)
  expect(first).toMatchObject({
    type: 'gesture',
    gesture: 'click',
    targetPath: 'button#go',
    session: baseSession,
  })
  expect(first.receivedAt).toEqual(expect.any(Number))
  expect(JSON.parse(lines[1]!)).toMatchObject({ type: 'error', message: 'boom' })
})

test('middleware ignores non-event requests, swallows an unwritable store, and warns once', () => {
  const storeDir = join(mkdtempSync(join(tmpdir(), 'vois-mirror-')), 'readonly')
  mkdirSync(storeDir)
  chmodSync(storeDir, 0o555)
  const storeFile = join(storeDir, 'events.jsonl')
  const middleware = mirrorMiddleware(storeFile, baseSession)
  const warns = vi.spyOn(console, 'warn').mockImplementation(() => {})

  expect(() =>
    runMiddleware(middleware, JSON.stringify({ type: 'gesture', gesture: 'click' })),
  ).not.toThrow()
  expect(existsSync(storeFile)).toBe(false)
  expect(warns).toHaveBeenCalledTimes(1)
  expect(String(warns.mock.calls[0])).toContain('store write failed')

  expect(() =>
    runMiddleware(middleware, JSON.stringify({ type: 'gesture', gesture: 'click' })),
  ).not.toThrow()
  expect(warns).toHaveBeenCalledTimes(1)

  warns.mockRestore()
  chmodSync(storeDir, 0o755)
  rmSync(storeDir, { recursive: true })
})

test('startSession derives the slug and git identity from the server root', () => {
  const repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: import.meta.dirname,
    encoding: 'utf8',
  }).trim()
  const session = startSession({
    config: { root: repoRoot, server: { port: 3021 } },
  })
  expect(session.worktree).toBe(worktreeSlug(repoRoot))
  expect(session.branch).not.toBe('unknown')
  expect(session.commit).toMatch(/^[0-9a-f]{40}$/)
  expect(session.port).toBe(3021)
  expect(session.host.length).toBeGreaterThan(0)
  expect(session.startedAt).toBeGreaterThan(0)
})
