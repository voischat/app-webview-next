import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vite-plus/test'
import {
  buildReport,
  classify,
  digestGroups,
  fingerprint,
  normalizeMessage,
  redactValue,
  renderDetail,
  scrubText,
  toReportJson,
  worktreeSlug,
} from './diag-core.mjs'

const DIAG_CLI = fileURLToPath(new URL('./diag.mjs', import.meta.url))

const CREDENTIAL_KEY_RE =
  /(?:access-token|token|sign|appid|authorization|password)(?:"\s*:\s*"|=)(?!\[redacted\])/gi

function windowError(message, stack, receivedAt, session) {
  return { type: 'error', errorSource: 'window', message, stack, receivedAt, session }
}

const SECRET_EVENT = {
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
  expect(b.fingerprint).toBe(a.fingerprint)
  expect(b.category).toBe('js-window-error')

  const c = classify(
    windowError(
      'Uncaught TypeError: x is not a function',
      'Error: y\n    at boot (main.js:1:1)',
      3,
    ),
  )
  expect(c.fingerprint).not.toBe(a.fingerprint)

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

test('redaction strips credential keys and scrubs credential query params', () => {
  const clean = redactValue(SECRET_EVENT)
  expect(clean.requestBody['access-token']).toBe('[redacted]')
  expect(clean.requestBody.nested.authorization).toBe('[redacted]')
  expect(clean.requestBody.nested.keep).toBe('me')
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

function runCli(args, mirrorDir) {
  return execFileSync('node', [DIAG_CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, VOIS_DEBUG_MIRROR_DIR: mirrorDir },
  })
}

function tempMirror() {
  return mkdtempSync(join(tmpdir(), 'vois-diag-'))
}

test('the CLI wires digest show-once semantics end to end', () => {
  const mirrorDir = tempMirror()
  const slug = 'demo-abc123'
  mkdirSync(join(mirrorDir, slug), { recursive: true })
  const store = join(mirrorDir, slug, 'events.jsonl')
  const line = (message, receivedAt) =>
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

test('scrubbing redacts bare credential params in message and stack text', () => {
  const marker = ['v4l', 'ue99'].join('')
  const out = scrubText(`Uncaught Error: fetch failed token=${marker} next=ok`)
  expect(out).toContain('token=[redacted]')
  expect(out).not.toContain(marker)
  expect(out).toContain('next=ok')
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
