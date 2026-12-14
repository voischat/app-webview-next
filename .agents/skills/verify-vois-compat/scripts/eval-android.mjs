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
import process from 'node:process'

const TIMEOUT_MS = 30_000

const args = process.argv.slice(2)
const listOnly = args.includes('--list')
const urlFlagIndex = args.indexOf('--url')
const urlFilter = urlFlagIndex === -1 ? null : args[urlFlagIndex + 1]
const expression = (urlFlagIndex === -1 ? args : args.filter((_, index) => index !== urlFlagIndex && index !== urlFlagIndex + 1)).join(' ')

if (!listOnly && !expression) {
  console.error('usage: node eval-android.mjs [--list] [--url <substring>] [expression]')
  process.exit(2)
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
if (listOnly) {
  console.log(JSON.stringify(pages.map(({ title, url }) => ({ title, url })), null, 1))
  process.exit(0)
}

const page = urlFilter === null ? pages[0] : pages.find((entry) => entry.url.includes(urlFilter))
if (!page) {
  console.error(`no page target${urlFilter === null ? '' : ` matching ${urlFilter}`} at ${listUrl}`)
  console.error(`known pages: ${JSON.stringify(pages.map((entry) => entry.url))}`)
  process.exit(1)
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
  if (output !== undefined) console.log(output)
  socket.close()
  process.exit(code)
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
