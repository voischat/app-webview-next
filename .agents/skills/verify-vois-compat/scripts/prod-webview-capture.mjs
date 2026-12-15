#!/usr/bin/env node
// Capture Network + console + exception traffic from a physical Android
// device's WebView over the flat CDP endpoint. Works on production release
// builds: since app 5.1.0 the webview_devtools_remote socket exists regardless
// of BuildConfig.DEBUG (observed 2026-12-15 on MI 8 / Android 10 / WebView 83).
//
//   node prod-webview-capture.mjs --seconds 30 --out capture.jsonl
//   node prod-webview-capture.mjs --seconds 30 --reload            # reload then capture
//   node prod-webview-capture.mjs --seconds 30 --bodies --match '/v2/' --out capture.jsonl
//
// URLs are redacted to origin+path at record time (the capture never writes
// query strings, so entry URLs' access tokens never land in the output file);
// stdout prints the same redacted form.

import { execFileSync } from 'node:child_process'
import { writeFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

const args = process.argv.slice(2)
function flag(name) {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}
const seconds = Number(flag('seconds') ?? 30)
const out = resolve(flag('out') ?? 'capture.jsonl')
const reload = args.includes('--reload')
const wantBodies = args.includes('--bodies')
const bodyMatch = new RegExp(flag('match') ?? '/v2/', 'i')
const urlFilter = flag('url')

function publicUrl(url) {
  const raw = String(url ?? '')
  if (!/^https?:/i.test(raw)) return `${raw.slice(0, 32)}…[non-http]`
  try {
    const parsed = new URL(raw)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return '<url>'
  }
}

const table = execFileSync('adb', ['shell', 'cat', '/proc/net/unix'], { encoding: 'utf8', timeout: 10_000 })
const sockets = [...new Set([...table.matchAll(/@?(webview_devtools_remote_\d+)/g)].map(m => m[1]))]
if (sockets.length === 0) {
  console.error('no webview_devtools_remote socket on the device; open an H5 page in the app first')
  process.exit(1)
}
const socketName = sockets[0]
const port = process.env.ANDROID_WEBVIEW_PORT ?? '9223'
execFileSync('adb', ['forward', `tcp:${port}`, `localabstract:${socketName}`], { timeout: 10_000 })

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) })).json()
const pages = targets.filter(t => t.type === 'page' && t.webSocketDebuggerUrl)
const page = urlFilter ? pages.find(t => t.url.includes(urlFilter)) : pages[0]
if (!page) {
  console.error(`no page target${urlFilter ? ` matching ${urlFilter}` : ''}; known: ${pages.map(t => publicUrl(t.url)).join(', ')}`)
  process.exit(1)
}
console.error(`capturing ${publicUrl(page.url)}${reload ? ' (after reload)' : ''} for ${seconds}s -> ${out}`)

const socket = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
const requests = new Map()
let row = 0

function send(method, params = {}) {
  return new Promise((resolvePromise) => {
    const mid = ++id
    pending.set(mid, resolvePromise)
    socket.send(JSON.stringify({ id: mid, method, params }))
  })
}

function record(kind, data) {
  appendFileSync(out, `${JSON.stringify({ ts: new Date().toISOString(), kind, ...data })}\n`)
  row += 1
}

function clip(text, max = 500) {
  const s = String(text ?? '')
  return s.length > max ? `${s.slice(0, max)}…[+${s.length - max}]` : s
}

socket.addEventListener('open', async () => {
  await send('Network.enable', { maxTotalBufferSize: 10_000_000, maxResourceBufferSize: 5_000_000 })
  await send('Runtime.enable')
  await send('Log.enable')
  writeFileSync(out, '')
  record('session', { url: publicUrl(page.url) })
  if (reload) await send('Page.enable') && await send('Page.reload', { ignoreCache: false })
  setTimeout(() => { console.error(`captured ${row} events`); process.exit(0) }, seconds * 1000)
})

socket.addEventListener('message', async (event) => {
  const message = JSON.parse(String(event.data))
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message.result ?? { error: message.error })
    pending.delete(message.id)
    return
  }
  const { method, params } = message
  if (method === 'Network.requestWillBeSent') {
    const { requestId, request } = params
    requests.set(requestId, { url: request.url, method: request.method, at: Date.now() })
    record('request', { requestId, url: publicUrl(request.url), method: request.method, type: params.type })
  } else if (method === 'Network.responseReceived') {
    const { requestId, response } = params
    const meta = requests.get(requestId)
    record('response', {
      requestId,
      url: publicUrl(response.url),
      method: meta?.method ?? '?',
      status: response.status,
      fromDiskCache: response.fromDiskCache ?? false,
      mimeType: response.mimeType,
      ms: meta ? Date.now() - meta.at : null,
    })
  } else if (method === 'Network.loadingFailed') {
    const meta = requests.get(params.requestId)
    record('failure', { requestId: params.requestId, url: meta ? publicUrl(meta.url) : '?', errorText: params.errorText, canceled: params.canceled })
  } else if (method === 'Network.loadingFinished' && wantBodies) {
    const meta = requests.get(params.requestId)
    if (!meta || !bodyMatch.test(meta.url)) return
    const body = await send('Network.getResponseBody', { requestId: params.requestId })
    if (body?.error) return
    const text = body.base64Encoded ? `[base64 ${body.body.length}B]` : clip(body.body, 20_000)
    record('body', { requestId: params.requestId, url: publicUrl(meta.url), status: null, text })
  } else if (method === 'Runtime.consoleAPICalled') {
    const text = params.args.map(a => a.value ?? a.description ?? '').join(' ')
    record('console', { level: params.type, text: clip(text) })
  } else if (method === 'Runtime.exceptionThrown') {
    record('exception', { text: clip(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text, 800) })
  } else if (method === 'Log.entryAdded') {
    record('browser', { level: params.entry.level, source: params.entry.source, text: clip(params.entry.text, 500) })
  } else if (method === 'Page.frameNavigated' && !params.frame.parentId) {
    record('lifecycle', { url: publicUrl(params.frame.url) })
  }
})

socket.addEventListener('error', () => { console.error('websocket error'); process.exit(1) })
socket.addEventListener('close', () => { console.error('target closed the connection'); process.exit(1) })
