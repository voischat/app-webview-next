#!/usr/bin/env node
// Evaluate an expression inside a physical Android device's WebView page target.
//
//   node eval-android.mjs '<expression>'
//   node eval-android.mjs --list
//   node eval-android.mjs --url '#/devices' '<expression>'
//   ANDROID_SERIAL=<serial> ANDROID_WEBVIEW_PORT=9223 node eval-android.mjs '<expression>'
//
// Android exposes the flat Chrome DevTools protocol: `adb forward` the
// `webview_devtools_remote_<pid>` unix socket, then speak CDP directly on
// http://127.0.0.1:<port>/json/list. The socket only exists on debug builds
// (WebView.setWebContentsDebuggingEnabled follows BuildConfig.DEBUG).

import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import process from 'node:process'

const TRACE_SETTLE_MS = 1200
const TIMEOUT_MS = 30_000

// Walk up to the workspace root; counting ../ levels breaks on symlinked
// script paths.
let dir = dirname(fileURLToPath(import.meta.url))
while (dir !== '/' && !existsSync(join(dir, 'pnpm-workspace.yaml'))) dir = dirname(dir)
const DEFAULT_TRACE_DIR = join(dir, 'apps/website/.tmp/verify/trace')
let TRACE_DIR = DEFAULT_TRACE_DIR

const args = process.argv.slice(2)
const listOnly = args.includes('--list')
const traceEnabled = args.includes('--trace')
const traceDirFlagIndex = args.indexOf('--trace-dir')
const traceDirOverride = traceDirFlagIndex === -1 ? null : args[traceDirFlagIndex + 1]
const urlFlagIndex = args.indexOf('--url')
const urlFilter = urlFlagIndex === -1 ? null : args[urlFlagIndex + 1]
const flagged = urlFlagIndex >= 0 ? [urlFlagIndex, urlFlagIndex + 1] : []
const expression = args
  .filter(
    (arg, index) =>
      arg !== '--trace' &&
      arg !== '--list' &&
      index !== traceDirFlagIndex &&
      index !== traceDirFlagIndex + 1 &&
      !flagged.includes(index),
  )
  .join(' ')
if (traceDirOverride) TRACE_DIR = traceDirOverride

if (!listOnly && !expression) {
  console.error('usage: node eval-android.mjs [--list] [--trace [--trace-dir <path>]] [--url <substring>] [expression]')
  process.exit(2)
}

function screenshot(name) {
  const image = execFileSync('adb', ['exec-out', 'screencap', '-p'], {
    encoding: 'buffer',
    timeout: 15_000,
    maxBuffer: 32 * 1024 * 1024,
  })
  const file = join(TRACE_DIR, `${name}.png`)
  writeFileSync(file, image)
  return file
}

let traceStamp = ''
let traceBeforePath = ''

function evaluateOnSocket(socket, expression) {
  return new Promise((resolve) => {
    const onMessage = (event) => {
      const message = JSON.parse(String(event.data))
      if (message.id === 7) {
        socket.removeEventListener('message', onMessage)
        resolve(message.result?.result?.value)
      }
    }
    socket.addEventListener('message', onMessage)
    socket.send(
      JSON.stringify({ id: 7, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }),
    )
  })
}

async function traceFinish(ok) {
  // A fixed sleep photographs blank shells after reloads; poll the page to a
  // stable complete state, then one grace beat for the render.
  const deadline = Date.now() + 6000
  while (Date.now() < deadline) {
    const state = await evaluateOnSocket(socket, 'document.readyState')
    if (state === 'complete') break
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  await new Promise((resolve) => setTimeout(resolve, TRACE_SETTLE_MS))
  const currentUrl = String((await evaluateOnSocket(socket, 'location.href')) ?? '')
  let relayInFront = false
  try {
    relayInFront = new URL(currentUrl).port === '5173'
  } catch {}
  if (relayInFront) {
    appendFileSync(
      join(TRACE_DIR, 'trace.jsonl'),
      `${JSON.stringify({ at: Date.now(), expression, ok, before: traceBeforePath, after: null, note: 'after shot skipped: Port Menu in front' })}\n`,
    )
    console.log(`trace: ${traceBeforePath} + <after skipped: Port Menu in front>`)
    return
  }
  const after = screenshot(`${traceStamp}-after`)
  appendFileSync(
    join(TRACE_DIR, 'trace.jsonl'),
    `${JSON.stringify({ at: Date.now(), expression, ok, before: traceBeforePath, after })}\n`,
  )
  console.log(`trace: ${traceBeforePath} + ${after}`)
}

function adb(...argv) {
  return execFileSync('adb', argv, { encoding: 'utf8', timeout: 10_000 })
}

function discoverSockets() {
  const table = adb('shell', 'cat', '/proc/net/unix')
  const sockets = [...table.matchAll(/@?(webview_devtools_remote_\d+)/g)].map((match) => match[1])
  const unique = [...new Set(sockets)]
  if (unique.length === 0) {
    console.error('no webview_devtools_remote socket on the device')
    console.error('open an H5 page in the app first (debug builds expose the socket)')
    process.exit(1)
  }
  if (unique.length === 1) return unique[0]

  // Several WebView processes: prefer the one that hosts the VOIS app.
  const processes = adb('shell', 'ps', '-A', '-o', 'PID,NAME')
  const pidToName = new Map(
    processes
      .split('\n')
      .slice(1)
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => parts.length >= 2)
      .map((parts) => [parts[0], parts[1]]),
  )
  const voisSocket = unique.find((socket) => {
    const pid = socket.match(/_(\d+)$/)?.[1]
    return pid !== undefined && (pidToName.get(pid) ?? '').includes('voistech')
  })
  return voisSocket ?? unique[0]
}

const socketName = discoverSockets()
const port = process.env.ANDROID_WEBVIEW_PORT ?? '9222'
adb('forward', `tcp:${port}`, `localabstract:${socketName}`)

const listUrl = `http://127.0.0.1:${port}/json/list`
let targets
try {
  const response = await fetch(listUrl, { signal: AbortSignal.timeout(5000) })
  targets = await response.json()
} catch (error) {
  console.error(`cannot reach ${listUrl}: ${error.cause?.code ?? error.message}`)
  process.exit(1)
}

const pages = (Array.isArray(targets) ? targets : []).filter(
  (entry) => entry?.type === 'page' && entry.webSocketDebuggerUrl,
)
// Entry URLs carry the access token in query and hash; never print them.
function publicUrl(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return '<url>'
  }
}

if (listOnly) {
  console.log(JSON.stringify(pages.map(({ title, url }) => ({ title, url: publicUrl(url) })), null, 1))
  process.exit(0)
}

const page = urlFilter === null ? pages[0] : pages.find((entry) => entry.url.includes(urlFilter))
if (!page) {
  console.error(`no page target${urlFilter === null ? '' : ` matching ${urlFilter}`} at ${listUrl}`)
  console.error(`known pages: ${JSON.stringify(pages.map((entry) => publicUrl(entry.url)))}`)
  process.exit(1)
}

if (traceEnabled) {
  const port = (() => {
    try {
      return new URL(page.url).port
    } catch {
      return ''
    }
  })()
  if (port === '5173') {
    console.error('trace disabled: the foreground page is the Port Menu relay (it renders the access token)')
    traceEnabled = false
  } else {
    try {
      mkdirSync(TRACE_DIR, { recursive: true })
      traceStamp = new Date().toISOString().replace(/[:.]/g, '-')
      traceBeforePath = screenshot(`${traceStamp}-before`)
    } catch (error) {
      console.error(`trace disabled (screenshot failed): ${String(error.message).split('\n')[0]}`)
      traceEnabled = false
    }
  }
}

const socket = new WebSocket(page.webSocketDebuggerUrl)
let settled = false

const timer = setTimeout(() => {
  settle(1, `TIMEOUT after ${TIMEOUT_MS / 1000}s: the page target never answered`)
}, TIMEOUT_MS)

function settle(code, output) {
  if (settled) return
  settled = true
  clearTimeout(timer)
  const finish = () => {
    if (output !== undefined) console.log(output)
    socket.close()
    process.exit(code)
  }
  if (traceEnabled) {
    traceFinish(code === 0)
      .then(finish)
      .catch((error) => {
        console.error(`trace after-shot failed: ${String(error.message).split('\n')[0]}`)
        finish()
      })
    return
  }
  finish()
}

socket.addEventListener('open', () => {
  socket.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true, awaitPromise: true },
    }),
  )
})

socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data))
  if (message.id !== 1) return
  if (message.error) {
    settle(1, `INSPECTOR_ERROR ${JSON.stringify(message.error)}`)
    return
  }
  if (message.result?.exceptionDetails) {
    const detail = message.result.exceptionDetails
    settle(1, `EXCEPTION ${detail.exception?.description ?? detail.text}`)
    return
  }
  const result = message.result?.result
  if (result === undefined || result === null) {
    settle(1, `unexpected reply: ${JSON.stringify(message)}`)
    return
  }
  if (result.type === 'string') {
    settle(0, result.value)
  } else if (Object.hasOwn(result, 'value')) {
    settle(0, JSON.stringify(result.value))
  } else {
    settle(0, JSON.stringify(result))
  }
})

socket.addEventListener('error', () => {
  console.error(`WebSocket error on ${page.webSocketDebuggerUrl}`)
  settle(1)
})

socket.addEventListener('close', () => {
  if (!settled) {
    console.error('connection closed before a reply')
    settle(1)
  }
})
