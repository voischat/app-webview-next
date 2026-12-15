#!/usr/bin/env node
// Reproduce the production legacy-fallback on a desktop engine of a chosen
// milestone: engines without import.meta.resolve (Chrome < 105) fail the
// @vitejs/plugin-legacy probe and load BOTH the modern and the legacy chunk
// sets, even though the modern chunks would run fine.
//
//   node repro-legacy-fallback.mjs --milestone 83 --seconds 25 \
//     --url 'https://api.voischat.cn/vois-app-webview-next/'
//
// Reads the sweep's browser cache (resolve.mjs downloads a missing milestone).
// Never prints query strings; the production URL only carries cbts.

import { execFile, execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

function flag(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const milestone = flag('milestone') ?? '83'
const seconds = Number(flag('seconds') ?? 25)
const url = flag('url') ?? 'https://api.voischat.cn/vois-app-webview-next/'
const port = flag('port') ?? '9333'

const root = process.env.CHROME_SWEEP_ROOT ?? join(homedir(), '.vois/tools/chrome-sweep/browsers')
const app = join(root, milestone, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium')
if (!existsSync(app)) {
  console.error(`Chromium ${milestone} not cached at ${app}; run resolve.mjs --milestones ${milestone} first`)
  process.exit(1)
}

const userDataDir = execFileSync('mktemp', ['-d'], { encoding: 'utf8' }).trim()
const chrome = execFile(app, [
  `--user-data-dir=${userDataDir}`,
  '--headless', '--no-first-run', '--disable-gpu',
  `--remote-debugging-port=${port}`, 'about:blank',
])
process.on('exit', () => { try { chrome.kill() } catch {} })

async function targets() {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`)
  return res.json()
}
let deadline = Date.now() + 15_000
let page
while (Date.now() < deadline) {
  try {
    page = (await targets()).find(t => t.type === 'page')
    if (page) break
  } catch {}
  await new Promise(r => setTimeout(r, 300))
}
if (!page) { console.error('chromium did not open a CDP page target'); process.exit(1) }

const socket = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const modern = new Set()
const legacy = new Set()
const exceptions = []
let warnText = ''

socket.addEventListener('open', () => {
  socket.send(JSON.stringify({ id: 1, method: 'Network.enable' }))
  socket.send(JSON.stringify({ id: 2, method: 'Runtime.enable' }))
  socket.send(JSON.stringify({ id: 3, method: 'Page.enable' }))
  socket.send(JSON.stringify({ id: 4, method: 'Page.navigate', params: { url } }))
})

socket.addEventListener('message', (event) => {
  const m = JSON.parse(String(event.data))
  if (m.method === 'Network.requestWillBeSent') {
    const path = m.params.request.url.split('?')[0]
    if (path.includes('-legacy-')) legacy.add(path.split('/').pop())
    else if (path.includes('/assets/') && path.endsWith('.js')) modern.add(path.split('/').pop())
  } else if (m.method === 'Runtime.exceptionThrown') {
    exceptions.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text ?? '').split('\n')[0])
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'warning') {
    const text = m.params.args.map(a => a.value ?? '').join(' ')
    if (text.includes('legacy chunks')) warnText = text
  }
})

setTimeout(() => {
  console.log(`engine milestone: ${milestone}`)
  console.log(`modern chunks requested: ${modern.size}`)
  console.log(`legacy chunks requested: ${legacy.size}`)
  console.log(`legacy fallback warning: ${warnText ? 'yes' : 'no'}`)
  console.log(`import.meta.resolve exceptions: ${exceptions.filter(t => t.includes('import.meta.resolve')).length}`)
  console.log('sample exceptions:', exceptions.slice(0, 3))
  console.log(`verdict: ${legacy.size > 0 && modern.size > 0 ? 'DOUBLE LOAD (modern + legacy both fetched)' : legacy.size > 0 ? 'legacy only' : 'modern only'}`)
  process.exit(0)
}, seconds * 1000)
