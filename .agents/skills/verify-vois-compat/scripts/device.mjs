import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

// Walk up to the workspace root; counting ../ levels breaks on symlinked
// script paths.
let repoDir = dirname(fileURLToPath(import.meta.url))
while (repoDir !== '/' && !existsSync(join(repoDir, 'pnpm-workspace.yaml'))) repoDir = dirname(repoDir)
const REPO_ROOT = repoDir
const EVENTS_PATH = join(REPO_ROOT, 'apps/website/.tmp/vois-webview-debug/events.jsonl')
const MIRROR_ROOT = join(homedir(), '.vois', 'webview-debug')
const DEFAULT_PORTS = [3021, 5173, 8081]
const MAX_CAPTURE_BYTES = 50 * 1024 * 1024
const ANDROID_APP_PACKAGE = 'com.voistech.chat'
const ANDROID_CDP_PROBE_PORT = 9223

/**
 * Ports seen in the diag mirror store's session lines. Each worktree picks
 * its own server port, so the doctor discovers them instead of guessing.
 * Dead ports simply do not answer the status probe.
 */
function discoveredPorts() {
  const ports = new Set()
  let entries = []
  try {
    entries = readdirSync(MIRROR_ROOT, { withFileTypes: true })
  } catch {
    return ports
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const file = join(MIRROR_ROOT, entry.name, 'events.jsonl')
    if (!existsSync(file)) continue
    try {
      const size = statSync(file).size
      const length = Math.min(size, 4096)
      const buffer = Buffer.alloc(length)
      const handle = openSync(file, 'r')
      try {
        readSync(handle, buffer, 0, length, size - length)
      } finally {
        closeSync(handle)
      }
      for (const match of buffer.toString('utf8').matchAll(/"port":\s*(\d+)/g)) {
        ports.add(Number(match[1]))
      }
    } catch {}
  }
  return ports
}

function portsFromArgv(argv) {
  const ports = []
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--port' && argv[index + 1]) ports.push(Number(argv[index + 1]))
  }
  return ports.filter((port) => Number.isInteger(port) && port > 0)
}

async function debugStatus(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/__debug/status`, {
      signal: AbortSignal.timeout(1500),
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

function tryJson(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/** Counts non-zero errcodes from a network body or a bridge reply, by source. */
function checkErrcode(body, errcodes, source, clientId) {
  if (body && Number.isFinite(body.errcode) && body.errcode !== 0) {
    const entry = errcodes[body.errcode] ?? { count: 0, sources: {}, clients: {} }
    entry.count += 1
    if (source) entry.sources[source] = (entry.sources[source] ?? 0) + 1
    if (clientId) entry.clients[clientId] = (entry.clients[clientId] ?? 0) + 1
    errcodes[body.errcode] = entry
  }
}

function summarizeCapture() {
  if (!existsSync(EVENTS_PATH)) {
    return { present: false, path: 'apps/website/.tmp/vois-webview-debug/events.jsonl' }
  }
  const sizeBytes = statSync(EVENTS_PATH).size
  if (sizeBytes > MAX_CAPTURE_BYTES) {
    return {
      present: true,
      path: 'apps/website/.tmp/vois-webview-debug/events.jsonl',
      sizeBytes,
      skipped: `larger than ${MAX_CAPTURE_BYTES} bytes`,
    }
  }

  const lines = readFileSync(EVENTS_PATH, 'utf8').split('\n').filter(Boolean)
  const counts = { lifecycle: 0, network: 0, console: 0, error: 0, bridge: 0, other: 0 }
  const bridgeDirections = {}
  const bridgeProtocols = new Set()
  const errcodes = {}
  const clients = {}
  const recent = []

  for (const line of lines) {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    const type = event.type ?? 'other'
    counts[type] = (counts[type] ?? 0) + 1
    const summary = { at: event.receivedAt ?? null, type }
    if (typeof event.clientId === 'string') {
      const client = clients[event.clientId] ?? { events: 0, userAgent: null }
      client.events += 1
      if (type === 'client' && typeof event.userAgent === 'string') client.userAgent = event.userAgent
      clients[event.clientId] = client
    }
    if (type === 'bridge') {
      const direction = event.direction ?? 'unknown'
      bridgeDirections[direction] = (bridgeDirections[direction] ?? 0) + 1
      const protocol = event.protocol ?? event.data?.type
      if (protocol) bridgeProtocols.add(String(protocol))
      summary.direction = event.direction ?? null
      summary.protocol = protocol ?? null
      checkErrcode(
        event.data,
        errcodes,
        typeof protocol === 'string' ? protocol : 'bridge',
        typeof event.clientId === 'string' ? event.clientId : null,
      )
      summary.errcode = event.data?.errcode ?? null
    }
    if (type === 'network') {
      const body = tryJson(event.responseBody)
      checkErrcode(body, errcodes)
      summary.method = event.method ?? null
      summary.status = event.status ?? null
      summary.errcode = body?.errcode ?? null
    }
    recent.push(summary)
  }

  return {
    present: true,
    path: 'apps/website/.tmp/vois-webview-debug/events.jsonl',
    sizeBytes,
    counts,
    bridgeDirections,
    bridgeProtocols: [...bridgeProtocols].sort((left, right) => left.localeCompare(right)),
    nonZeroErrcodes: errcodes,
    clients,
    recent: recent.slice(-5),
  }
}

const acceptance = [
  'App root present; the page is not the 出了点问题 error screen.',
  'The debug pipeline is live: /__debug/status answers or the L3 native bridge connects.',
  'A device row matches wl\\d{6,}|CF03|电量|Battery, or the screen agrees with the captured response.',
  'No app exceptions and no app-asset 404s; in bridge capture mode console and network come from the inspector/CDP.',
  'UI renders header title, list, and buttons at the viewport in use; no overlap and no horizontal overflow.',
  'Judge every reply by errcode, never by HTTP 200.',
]

const iosRunbook = [
  'Follow .agents/skills/verify-vois-native/SKILL.md; it owns the iOS procedure.',
  'Check the device: idevice_id -l; idevicedevmodectl list; sim-use ios-device devices --json.',
  'Start the inspect channel: ios_webkit_debug_proxy -u <UDID>, then curl -s http://127.0.0.1:9222/json/list.',
  'Open the debug entry in the app with ?capture=bridge; the entry lands on the Port Menu relay (:5173), which forwards to the worktree debug server; read console and network over the inspector.',
  'Drive JS: node .agents/skills/verify-vois-native/scripts/eval-ios.mjs \'location.hash = "#/devices"\'.',
  'Capture: node .agents/skills/verify-vois-native/scripts/send-ios.mjs Page.snapshotRect \'{"x":0,"y":0,"width":414,"height":812,"coordinateSystem":"Viewport"}\' --out apps/website/.tmp/verify/compat/device/ios/device-list.png',
  'Prove bridge behavior from events.jsonl; iOS 5.0.6 cannot do get-location, get-permissions, write-clipboard, or WeChat app pay.',
]

const androidRunbook = [
  'Android 12+ drives through the AndroMeld MCP flow: phone_connect, phone_launch VoiChat, phone_observe / phone_tap (element frame / 1.9216 = CSS px).',
  'Android 11 and below cannot use AndroMeld (it requires Android 12+): drive over adb + CDP with .agents/skills/verify-vois-compat/scripts/eval-android.mjs (see the adb section above).',
  'The app debug entry lands on the Port Menu relay (:5173, always running); forward from there to this worktree\'s server (main checkout :3021, this worktree :3022) — Port Menu carries the entry params to any worktree URL.',
  'Read apps/website/.tmp/vois-webview-debug/events.jsonl for bridge/network/console events; filter by client when several devices are attached (URL host and the client event\'s UA tell them apart). Judge by errcode, not HTTP status. Identical bridge receives coalesce for 30s, so a fresh navigation\'s structured receive can arrive late as one repeatCount row; the console copy answers immediately.',
  'Screenshots on the adb path: adb exec-out screencap -p; add --trace --trace-dir <evidence dir> to eval-android to keep before/after shots inside the run\'s evidence directory. A sleeping screen yields a black PNG and a locked screen yields the lockscreen; unlock with a swipe and re-read the page clientId afterwards. Writes (unbind, fence, reminder) only on a sacrificial test device, and restore it afterwards.',
  'Web-debug entries run simulated feature mode by default (feature probes answer all-true even on the phone); the native reply still lands in the capture (VoiChat 5.1.1: get-feature-support -> errcode -1). The /feature-support page 调试模拟 switch reveals native truth.',
  "BACK pops the H5 hash history before the activity closes; eval-android.mjs 'history.length' counts the pops, so blind back-presses look like a loop but are not.",
  'Native location, permission prompts, and payment need the real app; the DevServer has only stubs.',
]

function adb(args, timeoutMs = 8000) {
  return execFileSync('adb', args, { encoding: 'utf8', timeout: timeoutMs }).trimEnd()
}

async function cdpProbe(port, path) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(3000) })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

/**
 * Read-only probe of the adb real-device debug path (Android 11 and below,
 * where AndroMeld does not reach). Reports state only; a missing or
 * unauthorized phone degrades the report instead of failing the doctor.
 */
async function probeAndroid() {
  const report = { devices: [], phone: null }
  let table
  try {
    table = adb(['devices', '-l'])
  } catch (error) {
    report.error = `adb unavailable: ${String(error.message).split('\n')[0]}`
    return report
  }
  report.devices = table
    .split('\n')
    .slice(1)
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const [serial, state] = line.split(/\s+/)
      return { serial, state }
    })

  const phone =
    report.devices.find((device) => device.state === 'device') ??
    report.devices.find((device) => device.state === 'unauthorized')
  if (!phone) return report
  if (phone.state === 'unauthorized') {
    report.phone = { serial: phone.serial, state: 'unauthorized', hint: 'accept the USB debugging prompt on the phone' }
    return report
  }

  const entry = { serial: phone.serial, state: 'device' }
  try {
    entry.android = adb(['-s', phone.serial, 'shell', 'getprop', 'ro.build.version.release'])
  } catch {}
  try {
    const webview = adb(['-s', phone.serial, 'shell', 'dumpsys', 'webviewupdate'])
    entry.webview = webview.match(/Current WebView package \(name, version\): \(([^)]+)\)/)?.[1] ?? 'unknown'
  } catch {}
  try {
    const pkg = adb(['-s', phone.serial, 'shell', 'dumpsys', 'package', ANDROID_APP_PACKAGE])
    entry.appVersion = pkg.match(/versionName=([^\s]+)/)?.[1] ?? 'not installed'
    entry.appDebuggable = pkg.includes('DEBUGGABLE')
  } catch {
    entry.appVersion = 'dumpsys failed'
  }
  try {
    const unix = adb(['-s', phone.serial, 'shell', 'cat', '/proc/net/unix'])
    entry.devtoolsSockets = [
      ...new Set([...unix.matchAll(/webview_devtools_remote_\d+/g)].map((match) => match[0])),
    ].slice(0, 3)
  } catch {
    entry.devtoolsSockets = []
  }

  const socket = entry.devtoolsSockets?.[0]
  if (!socket) {
    entry.hint = 'no webview_devtools_remote socket; open an H5 page in the debug build first'
    report.phone = entry
    return report
  }
  try {
    adb(['-s', phone.serial, 'forward', `tcp:${ANDROID_CDP_PROBE_PORT}`, `localabstract:${socket}`])
    const version = await cdpProbe(ANDROID_CDP_PROBE_PORT, '/json/version')
    if (version) {
      const pages = await cdpProbe(ANDROID_CDP_PROBE_PORT, '/json/list')
      entry.cdp = {
        attachable: true,
        browser: version.Browser,
        pageTargets: Array.isArray(pages) ? pages.length : 'unknown',
      }
    } else {
      entry.cdp = { attachable: false }
    }
  } catch {
    entry.cdp = { attachable: false }
  } finally {
    try {
      adb(['-s', phone.serial, 'forward', '--remove', `tcp:${ANDROID_CDP_PROBE_PORT}`])
    } catch {}
  }
  report.phone = entry
  return report
}

const argv = process.argv.slice(2)
const json = argv.includes('--json')
const portsFromArgs = portsFromArgv(argv)
const ports =
  portsFromArgs.length > 0
    ? portsFromArgs
    : [...new Set([...DEFAULT_PORTS, ...discoveredPorts()])].sort((left, right) => left - right)

const probed = await Promise.all(
  ports.map(async (port) => ({ port, status: await debugStatus(port) })),
)
const servers = probed
  .filter((entry) => entry.status !== null)
  .map((entry) => ({ port: entry.port, ...entry.status }))

function sessionLabel(value) {
  return Number.isFinite(value) ? new Date(value).toISOString() : 'unknown'
}

const warnings = servers
  .filter((server) => server.count <= 1)
  .map(
    (server) =>
      `http://127.0.0.1:${server.port} has ${server.count} event(s); open the H5 page before trusting the capture`,
  )

const capture = summarizeCapture()
const report = {
  debugServers: servers,
  warnings,
  capture,
  android: await probeAndroid(),
  acceptance,
  runbook: { ios: iosRunbook, android: androidRunbook },
}

if (json) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log('Layer 3 device doctor\n')
  if (servers.length === 0) {
    console.log(
      `No debug server answered on ${ports.join(', ')}. Start one first: cd apps/website && vp dev --host --port 3021`,
    )
  } else {
    for (const server of servers) {
      console.log(
        `debug server http://127.0.0.1:${server.port}: ${server.count} event(s), ${server.sizeBytes} bytes, session ${sessionLabel(server.sessionStartedAt)}`,
      )
    }
    for (const warning of warnings) console.log(`warning: ${warning}`)
  }

  if (!capture.present) {
    console.log('capture: not created yet (a debug server truncates and creates it at startup)')
  } else if (capture.skipped) {
    console.log(`capture: skipped (${capture.skipped})`)
  } else {
    console.log(
      `capture: ${capture.counts.bridge} bridge, ${capture.counts.network} network, ${capture.counts.error} error events`,
    )
    if (capture.bridgeProtocols.length > 0) {
      console.log(`bridge protocols: ${capture.bridgeProtocols.join(', ')}`)
    }
    const errcodes = Object.entries(capture.nonZeroErrcodes)
    if (errcodes.length > 0) {
      console.log('non-zero errcodes:')
      for (const [code, info] of errcodes) {
        const sources = Object.keys(info.sources).join(', ')
        const clients = Object.entries(info.clients ?? {})
          .map(([id, count]) => `${id}:${count}`)
          .join(', ')
        const detail = clients ? `${sources}; clients ${clients}` : sources
        console.log(`- errcode ${code} x${info.count} (${detail})`)
      }
    }
    const clientEntries = Object.entries(capture.clients ?? {})
    if (clientEntries.length > 0) {
      console.log('capture clients (filter events by clientId when several devices share the file):')
      for (const [id, info] of clientEntries) {
        const ua = typeof info.userAgent === 'string' ? ` ${info.userAgent.slice(0, 70)}` : ''
        console.log(`- ${id} (${info.events} events)${ua}`)
      }
    }
  }

  console.log('\nAcceptance')
  for (const line of acceptance) console.log(`- ${line}`)

  console.log('\niOS')
  for (const line of iosRunbook) console.log(`- ${line}`)

  console.log('\nAndroid (adb — the path for Android 11 and below; AndroMeld covers 12+)')
  const android = report.android
  if (android.error) {
    console.log(`- ${android.error}`)
  } else if (android.devices.length === 0) {
    console.log('- no adb device attached (plug the phone in and accept the USB debugging prompt)')
  } else {
    for (const device of android.devices) {
      console.log(`- adb device ${device.serial}: ${device.state}`)
    }
    const phone = android.phone
    if (phone) {
      if (phone.state === 'unauthorized') {
        console.log(`- ${phone.serial}: unauthorized — ${phone.hint}`)
      } else {
        console.log(
          `- ${phone.serial}: Android ${phone.android ?? '?'}, WebView ${phone.webview ?? '?'}, VoiChat ${phone.appVersion ?? '?'}${phone.appDebuggable ? ' (DEBUGGABLE)' : ' (release build — remote debugging off)'}`,
        )
        if (phone.cdp?.attachable) {
          console.log(
            `- CDP attachable on ${phone.devtoolsSockets[0]}: ${phone.cdp.browser}, ${phone.cdp.pageTargets} page target(s); drive with eval-android.mjs`,
          )
        } else if (phone.cdp && !phone.cdp.attachable) {
          console.log(`- CDP not attachable on ${phone.devtoolsSockets[0]} (socket present but no answer)`)
        } else if (phone.hint) {
          console.log(`- ${phone.hint}`)
        }
      }
    }
  }
  for (const line of androidRunbook) console.log(`- ${line}`)

  console.log(
    '\nReal-phone driving stays with the agent through the native MCP/inspector channels.',
  )
}

process.exit(servers.length > 0 ? 0 : 1)
