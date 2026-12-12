import { execFileSync, spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vite-plus/test'
import {
  buildReport,
  classify,
  digestGroups,
  fingerprint,
  formatRecent,
  normalizeMessage,
  recentEntries,
  redactValue,
  renderDetail,
  scrubText,
  toRecentJson,
  toReportJson,
  worktreeSlug,
  type DiagClient,
  type DiagEvent,
  type DiagSession,
} from './diag-core.ts'

const DIAG_CLI = fileURLToPath(new URL('./diag.ts', import.meta.url))

const CREDENTIAL_KEY_RE =
  /(?:access-token|token|sign|appid|authorization|password)(?:"\s*:\s*"|=)(?!\[redacted\])/gi

function windowError(
  message: string,
  stack: string,
  receivedAt: number,
  session?: DiagSession,
): DiagEvent {
  return { type: 'error', errorSource: 'window', message, stack, receivedAt, session }
}

const SECRET_EVENT: DiagEvent = {
  type: 'network',
  method: 'GET',
  url: [
    'https://api.voischat.cn/v2/user/get-my-user-info?token=',
    'tk',
    '9q',
    '&sign=',
    'sg',
    '4m',
    '&appid=991',
  ].join(''),
  status: 500,
  receivedAt: 1000,
  requestBody: { 'access-token': 'sekret', nested: { authorization: 'Bearer abc', keep: 'me' } },
  session: {
    worktree: 'wt-1',
    branch: 'main',
    commit: 'c',
    host: 'mac.local',
    port: 3021,
    startedAt: 1,
  },
}

test('normalization collapses digits, hex runs, uuids, quoted strings, and whitespace', () => {
  expect(normalizeMessage('id 12345 and 42')).toBe('id # and #')
  expect(normalizeMessage('device 1848581 vs 1848999')).toBe('device # vs #')
  expect(normalizeMessage('session 3f2b9c1a-77d4-4e1f-9a2b-0c5d6e7f8a90')).toBe('session <id>')
  expect(normalizeMessage('hash cafebabe1234')).toBe('hash <id>')
  expect(normalizeMessage("msg 'timeout 3s' done")).toBe('msg "…" done')
  expect(normalizeMessage('a\n  b\tc')).toBe('a b c')
  expect(normalizeMessage('app.js:42:7')).toBe('app.js:#:#')
})

test('fingerprints are stable across id and digit noise and split different errors', () => {
  const a = classify(
    windowError(
      'Cannot read property id of undefined for device 1848581',
      'Error: x\n    at render (app.js:42:7)',
      1,
    ),
  )
  const b = classify(
    windowError(
      'Cannot read property id of undefined for device 9900112',
      'Error: x\n    at render (app.js:512:3)',
      2,
    ),
  )
  expect(a).not.toBeNull()
  expect(b?.fingerprint).toBe(a?.fingerprint)
  expect(b?.category).toBe('js-window-error')

  const c = classify(
    windowError(
      'Uncaught TypeError: x is not a function',
      'Error: y\n    at boot (main.js:1:1)',
      3,
    ),
  )
  expect(c?.fingerprint).not.toBe(a?.fingerprint)

  expect(fingerprint('cat', 'same', 'frame')).toBe(fingerprint('cat', 'same', 'frame'))
})

test('classifier routes bridge errcodes, unknown actions, network status, and console errors', () => {
  expect(
    classify({
      type: 'bridge',
      direction: 'receive',
      protocol: 'get-page-params',
      data: { errcode: 27, errmsg: '没有设备' },
    }),
  ).toMatchObject({ category: 'bridge-errcode:get-page-params:27' })
  expect(
    classify({
      type: 'bridge',
      direction: 'receive',
      protocol: 'close-page',
      data: { errcode: 1, errmsg: 'Unknown action' },
    }),
  ).toMatchObject({ category: 'native-unknown-action' })
  expect(
    classify({ type: 'network', method: 'POST', url: 'https://h/v2/device/contacts', status: 404 }),
  ).toMatchObject({ category: 'network-status:4xx' })
  expect(classify({ type: 'console', level: 'error', args: ['boom', { code: 3 }] })).toMatchObject({
    category: 'console-error',
  })
  expect(classify({ type: 'gesture', gesture: 'click' })).toBeNull()
  expect(
    classify({ type: 'network', method: 'GET', url: 'https://h/v2/ok', status: 200 }),
  ).toBeNull()
})

test('Unsupported native refusals classify as unknown-action with their protocol and text', () => {
  const refused = classify({
    type: 'bridge',
    direction: 'receive',
    protocol: 'get-feature-support',
    data: { errcode: -1, errmsg: 'Unsupported type: get-feature-support' },
  })
  expect(refused).toMatchObject({ category: 'native-unknown-action' })

  const plainRefusal = classify({
    type: 'bridge',
    direction: 'receive',
    protocol: 'get-feature-support',
    data: { errcode: -1, errmsg: 'Unsupported type: get-device-list' },
  })
  expect(plainRefusal?.fingerprint).not.toBe(refused?.fingerprint)

  expect(
    classify({
      type: 'bridge',
      direction: 'receive',
      protocol: 'get-page-params',
      data: { errcode: 27, errmsg: '没有设备' },
    }),
  ).toMatchObject({ category: 'bridge-errcode:get-page-params:27' })
})

test('redaction strips credential keys and scrubs credential query params', () => {
  const clean = redactValue(SECRET_EVENT)
  expect(clean.requestBody).toMatchObject({
    'access-token': '[redacted]',
    nested: { authorization: '[redacted]', keep: 'me' },
  })
  expect(clean.url).toContain('token=[redacted]')
  expect(clean.url).toContain('sign=[redacted]')
  expect(JSON.stringify(clean)).not.toContain('sekret')

  expect(scrubText(['http://h/p?password=', 'pw', '77'].join(''))).toBe(
    'http://h/p?password=[redacted]',
  )
})

test('report and detail output never leak a credential value', () => {
  const groups = buildReport([
    SECRET_EVENT,
    windowError('boom', 'Error: boom\n    at a (a.js:1:1)', 5),
  ])
  const all = JSON.stringify(toReportJson(groups)) + renderDetail([SECRET_EVENT])
  expect(CREDENTIAL_KEY_RE.test(all)).toBe(false)
  for (const secret of ['sekret', 'Bearer abc', 'abc123', 'deadc0de']) {
    expect(all).not.toContain(secret)
  }
})

test('digest shows a finding once, then nothing, then a new finding again', () => {
  const first = windowError('Cannot read x of undefined 1', 'Error\n    at a (a.js:1:1)', 100)
  const groups = buildReport([first])
  expect(digestGroups(groups, 0)).toHaveLength(1)

  expect(digestGroups(groups, 150)).toHaveLength(0)

  const repeat = windowError('Cannot read x of undefined 1', 'Error\n    at a (a.js:1:1)', 400)
  expect(digestGroups(buildReport([first, repeat]), 150)).toHaveLength(0)

  const fresh = windowError('A brand new failure 2', 'Error\n    at b (b.js:2:2)', 400)
  const refreshed = buildReport([first, repeat, fresh])
  expect(digestGroups(refreshed, 150)).toHaveLength(1)
  expect(digestGroups(refreshed, 150)[0].sample.receivedAt).toBe(400)
})

function runCli(args: string[], mirrorDir: string): string {
  return execFileSync('node', [DIAG_CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, VOIS_DEBUG_MIRROR_DIR: mirrorDir },
  })
}

function tempMirror(): string {
  return mkdtempSync(join(tmpdir(), 'vois-diag-'))
}

function runNotify(
  args: string[],
  mirrorDir: string,
  extraEnv: Record<string, string> = {},
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('node', [DIAG_CLI, ...args], {
      cwd: mkdtempSync(join(tmpdir(), 'vois-diag-cwd-')),
      env: { ...process.env, VOIS_DEBUG_MIRROR_DIR: mirrorDir, ...extraEnv },
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('close', (status) => resolve({ status, stdout, stderr }))
  })
}

test('the CLI wires digest show-once semantics end to end', () => {
  const mirrorDir = tempMirror()
  const slug = 'demo-abc123'
  mkdirSync(join(mirrorDir, slug), { recursive: true })
  const store = join(mirrorDir, slug, 'events.jsonl')
  const line = (message: string, receivedAt: number): string =>
    JSON.stringify(
      windowError(message, 'Error\n    at handler (app.js:9:9)', receivedAt, {
        worktree: slug,
        branch: 'main',
        commit: 'c0ffee',
        host: 'mac.local',
        port: 3021,
        startedAt: 0,
      }),
    )

  const hour = 3600_000
  writeFileSync(
    store,
    [
      line('TypeError unit one', Date.now() - hour),
      line('RangeError unit two', Date.now() - hour + 1000),
    ].join('\n') + '\n',
  )

  const firstRun = runCli(['--digest'], mirrorDir)
  expect(firstRun).toContain('js-window-error')
  expect(CREDENTIAL_KEY_RE.test(firstRun)).toBe(false)
  expect(existsSync(join(mirrorDir, '.digest-state.json'))).toBe(true)

  const secondRun = runCli(['--digest'], mirrorDir)
  expect(secondRun).toContain('no new findings')

  writeFileSync(
    store,
    readFileSync(store, 'utf8').trimEnd() +
      '\n' +
      line('TypeError unit three', Date.now() + 2000) +
      '\n',
  )
  const thirdRun = runCli(['--digest'], mirrorDir)
  expect(thirdRun).toContain('TypeError')
  expect(thirdRun).not.toContain('RangeError')
})

test('notify without a configured webhook is silent, exits zero, and writes no state', async () => {
  const mirrorDir = tempMirror()
  mkdirSync(join(mirrorDir, 'wt'), { recursive: true })
  writeFileSync(join(mirrorDir, 'wt', 'events.jsonl'), JSON.stringify(SECRET_EVENT) + '\n')

  const result = await runNotify(['--notify'], mirrorDir)
  expect(result.status).toBe(0)
  expect(result.stdout).toBe('')
  expect(existsSync(join(mirrorDir, '.notify-state.json'))).toBe(false)
})

test('notify posts redacted findings to the webhook and records its checkpoint on success', async () => {
  const mirrorDir = tempMirror()
  mkdirSync(join(mirrorDir, 'wt'), { recursive: true })
  writeFileSync(join(mirrorDir, 'wt', 'events.jsonl'), JSON.stringify(SECRET_EVENT) + '\n')

  const bodies: string[] = []
  const server = createServer((request, response) => {
    let text = ''
    request.on('data', (chunk) => {
      text += chunk
    })
    request.on('end', () => {
      bodies.push(text)
      response.writeHead(200).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  // SAFETY: the server was awaited into listening on a TCP port, so address() is an AddressInfo; the string form exists only for Unix-socket listeners.
  const address = server.address() as { port: number }
  writeFileSync(
    join(mirrorDir, 'webhook.json'),
    JSON.stringify({ url: `http://127.0.0.1:${address.port}/notify` }),
  )
  try {
    const first = await runNotify(['--notify'], mirrorDir)
    expect(first.status).toBe(0)
    expect(first.stdout).toBe('')
    expect(bodies).toHaveLength(1)
    const body = JSON.parse(bodies[0])
    expect(body.newCount).toBe(1)
    expect(body.findings).toHaveLength(1)
    expect(body.findings[0]).toMatchObject({ category: 'network-status:5xx' })
    expect(body.findings[0].sample.url).toContain('token=[redacted]')
    expect(body.findings[0].sample.url).toContain('sign=[redacted]')
    expect(body.findings[0].sample.requestBody['access-token']).toBe('[redacted]')
    expect(CREDENTIAL_KEY_RE.test(bodies[0])).toBe(false)
    expect(bodies[0]).not.toContain('sekret')
    const state = JSON.parse(readFileSync(join(mirrorDir, '.notify-state.json'), 'utf8'))
    expect(state.lastNotifyAt).toBeGreaterThan(0)

    const second = await runNotify(['--notify'], mirrorDir)
    expect(second.status).toBe(0)
    expect(second.stdout).toBe('')
    expect(bodies).toHaveLength(1)
  } finally {
    server.close()
  }
})

test('notify with an unreachable webhook fails loudly and leaves the checkpoint untouched', async () => {
  const mirrorDir = tempMirror()
  mkdirSync(join(mirrorDir, 'wt'), { recursive: true })
  writeFileSync(join(mirrorDir, 'wt', 'events.jsonl'), JSON.stringify(SECRET_EVENT) + '\n')

  const server = createServer(() => {})
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  // SAFETY: the server was awaited into listening on a TCP port, so address() is an AddressInfo; the string form exists only for Unix-socket listeners.
  const address = server.address() as { port: number }
  const port = address.port
  await new Promise<void>((resolve) => server.close(() => resolve()))

  const result = await runNotify(['--notify'], mirrorDir, {
    VOIS_DIAG_WEBHOOK_URL: `http://127.0.0.1:${port}/notify`,
  })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('diag notify failed')
  expect(existsSync(join(mirrorDir, '.notify-state.json'))).toBe(false)
})

test('the CLI report groups by fingerprint and detail prints the full redacted event', () => {
  const mirrorDir = tempMirror()
  mkdirSync(join(mirrorDir, 'wt'), { recursive: true })
  writeFileSync(join(mirrorDir, 'wt', 'events.jsonl'), JSON.stringify(SECRET_EVENT) + '\n')

  const report = JSON.parse(runCli(['--json'], mirrorDir))
  expect(report).toHaveLength(1)
  expect(report[0]).toMatchObject({ category: 'network-status:5xx', count: 1 })
  expect(report[0].worktrees).toEqual(['wt-1'])
  expect(CREDENTIAL_KEY_RE.test(JSON.stringify(report))).toBe(false)

  const detail = runCli(['--detail', report[0].fingerprint.slice(0, 6)], mirrorDir)
  const parsed = JSON.parse(detail)
  expect(parsed.status).toBe(500)
  expect(parsed.requestBody['access-token']).toBe('[redacted]')
  expect(CREDENTIAL_KEY_RE.test(detail)).toBe(false)

  expect(runCli(['--kind', 'js-window'], mirrorDir)).toContain('no findings')
})

test('report groups carry the client devices that produced them', () => {
  const mirrorDir = tempMirror()
  mkdirSync(join(mirrorDir, 'wt'), { recursive: true })
  const session: DiagSession = {
    worktree: 'wt-1',
    branch: 'main',
    commit: 'c',
    host: 'mac.local',
    port: 3021,
    startedAt: 1,
  }
  const event = (client?: DiagClient): DiagEvent => ({
    ...SECRET_EVENT,
    session: client === undefined ? session : { ...session, client },
  })
  writeFileSync(
    join(mirrorDir, 'wt', 'events.jsonl'),
    [
      JSON.stringify(event()),
      JSON.stringify(
        event({
          platform: 'ios-webview',
          engine: 'webkit',
          engineVersion: '605.1.15',
          osVersion: '18.1',
        }),
      ),
      JSON.stringify(
        event({
          platform: 'android-webview',
          engine: 'chrome',
          engineVersion: '107',
          osVersion: '12',
        }),
      ),
    ].join('\n') + '\n',
  )

  const report = JSON.parse(runCli(['--json'], mirrorDir))
  expect(report[0].devices).toEqual(['android-webview/107', 'ios-webview/605.1.15'])

  const text = runCli([], mirrorDir)
  expect(text).toContain('ios-webview/605.1.15')
})

test('scrubbing redacts bare credential params in message and stack text', () => {
  const marker = ['v4l', 'ue99'].join('')
  const out = scrubText(`Uncaught Error: fetch failed token=${marker} next=ok`)
  expect(out).toContain('token=[redacted]')
  expect(out).not.toContain(marker)
  expect(out).toContain('next=ok')
})

test('recent entries take the chronologically last events and keep file order for ties', () => {
  const make = (message: string, receivedAt: number, trail?: DiagEvent['trail']): DiagEvent => ({
    ...windowError(message, `Error\n    at x (${message}.js:1:1)`, receivedAt),
    trail,
  })
  const events = [make('first', 300), make('oldest', 100), make('middle', 200)]
  expect(recentEntries(events, 2).map((entry) => entry.event.message)).toEqual(['middle', 'first'])

  const tied = [make('a', 200), make('b', 200), make('c', 100)]
  expect(recentEntries(tied, 2).map((entry) => entry.event.message)).toEqual(['a', 'b'])
  expect(recentEntries(tied, 1).map((entry) => entry.event.message)).toEqual(['b'])
})

test('recent formatting prints time, category, fingerprint, summary, and the detail hint', () => {
  const event = windowError(
    'Cannot read x of undefined',
    'Error\n    at a (a.js:1:1)',
    1_700_000_000_000,
  )
  const lines = formatRecent(recentEntries([event], 10)).split('\n')
  expect(lines).toHaveLength(2)
  expect(lines[0]).toMatch(
    /^\d\d:\d\d {2}js-window-error\s{2,}[0-9a-f]{6} {2}window: Cannot read x of undefined/,
  )
  expect(lines[1]).toMatch(/^use --detail [0-9a-f]{6} for the full event$/)
  expect(formatRecent(recentEntries([], 10))).toBe('no findings')
})

test('recent json entries stay compact and keep the gesture trail when present', () => {
  const trail = [{ at: 1, gesture: 'click', targetPath: 'button#go', route: '#/login' }]
  const events: DiagEvent[] = [
    {
      ...windowError('with trail', 'Error\n    at a (a.js:1:1)', 1_700_000_000_000),
      trail,
    },
    {
      type: 'network',
      method: 'GET',
      url: 'https://h/v2/x',
      status: 500,
      receivedAt: 1_700_000_000_001,
    },
  ]
  const entries = toRecentJson(recentEntries(events, 10))
  expect(entries).toHaveLength(2)
  expect(entries[0]).toMatchObject({
    at: 1_700_000_000_000,
    category: 'js-window-error',
    trail,
  })
  expect(entries[0].fingerprint).toMatch(/^[0-9a-f]{6}$/)
  expect(entries[1].trail).toBeUndefined()
  expect(Object.keys(JSON.parse(JSON.stringify(entries[1])))).toEqual([
    'at',
    'category',
    'fingerprint',
    'summary',
  ])
})

test('the CLI --recent view defaults to 10 events and applies --json', () => {
  const mirrorDir = tempMirror()
  mkdirSync(join(mirrorDir, 'wt'), { recursive: true })
  const base = 1_700_000_000_000
  const session: DiagSession = {
    worktree: 'wt-1',
    branch: 'main',
    commit: 'c',
    host: 'mac.local',
    port: 3021,
    startedAt: 0,
  }
  const lines: string[] = []
  for (let index = 0; index < 12; index += 1) {
    lines.push(
      JSON.stringify(
        windowError(
          `recent probe ${index}`,
          'Error\n    at x (x.js:1:1)',
          base + index * 1000,
          session,
        ),
      ),
    )
  }
  writeFileSync(join(mirrorDir, 'wt', 'events.jsonl'), lines.join('\n') + '\n')

  const out = runCli(['--recent'], mirrorDir)
  const outLines = out.trim().split('\n')
  expect(outLines).toHaveLength(11)
  expect(outLines[0]).toMatch(
    /^\d\d:\d\d {2}js-window-error\s{2,}[0-9a-f]{6} {2}window: recent probe 2/,
  )
  expect(outLines[9]).toContain('recent probe 11')
  expect(outLines[10]).toMatch(/^use --detail [0-9a-f]{6} for the full event$/)

  const recentJson = JSON.parse(runCli(['--recent', '2', '--json'], mirrorDir))
  expect(recentJson).toHaveLength(2)
  expect(recentJson[0]).toMatchObject({
    at: base + 10_000,
    category: 'js-window-error',
  })
  expect(recentJson[1].summary).toContain('recent probe 11')
})

test('worktreeSlug formulas stay identical between the mirror and the CLI', async () => {
  const plugin = await import('../plugins/debug-capture-mirror.ts')
  for (const cwd of ['/tmp/one', '/tmp/two spaces/x']) {
    expect(plugin.worktreeSlug(cwd)).toBe(worktreeSlug(cwd))
  }
})

test('the CLI skips the local capture when this worktree is mirrored, and falls back when not', () => {
  const workDir = realpathSync(mkdtempSync(join(tmpdir(), 'vois-diag-cwd-')))
  const slug = worktreeSlug(workDir)
  const mirrorDir = tempMirror()
  const event = windowError('dedupe probe event', 'Error\n    at x (x.js:1:1)', 900, {
    worktree: slug,
    branch: 'main',
    commit: 'c',
    host: 'mac.local',
    port: 3021,
    startedAt: 0,
  })
  mkdirSync(join(mirrorDir, slug), { recursive: true })
  writeFileSync(join(mirrorDir, slug, 'events.jsonl'), JSON.stringify(event) + '\n')
  const localFile = join(workDir, '.tmp', 'vois-webview-debug', 'events.jsonl')
  mkdirSync(join(workDir, '.tmp', 'vois-webview-debug'), { recursive: true })
  const { session: _localSession, ...bareEvent } = event
  writeFileSync(localFile, JSON.stringify(bareEvent) + '\n')

  const mirrored = JSON.parse(
    execFileSync('node', [DIAG_CLI, '--json'], {
      encoding: 'utf8',
      cwd: workDir,
      env: { ...process.env, VOIS_DEBUG_MIRROR_DIR: mirrorDir },
    }),
  )
  expect(mirrored).toHaveLength(1)
  expect(mirrored[0].count).toBe(1)
  expect(mirrored[0].worktrees).toEqual([slug])

  const fallback = JSON.parse(
    execFileSync('node', [DIAG_CLI, '--json'], {
      encoding: 'utf8',
      cwd: workDir,
      env: { ...process.env, VOIS_DEBUG_MIRROR_DIR: join(mirrorDir, 'empty-none') },
    }),
  )
  expect(fallback).toHaveLength(1)
  expect(fallback[0].worktrees).toEqual(['(local)'])
})
