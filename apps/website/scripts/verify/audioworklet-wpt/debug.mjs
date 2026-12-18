import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename } from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { stripTypeScriptTypes } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readdirSync } from 'node:fs'

const here = fileURLToPath(new URL('.', import.meta.url))
const vendorDir = join(here, 'vendor')
const shimSource = stripTypeScriptTypes(
  readFileSync(join(here, '../../../src/weila/audio-worklet-polyfill.ts'), 'utf8'),
).replace(/^export /gm, '')
const port = 53180
const files = new Map()
function collect(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name)
    if (e.isDirectory()) collect(f)
    else files.set(basename(e.name), f)
  }
}
collect(vendorDir)
const server = http.createServer((req, res) => {
  const wanted = basename(new URL(req.url ?? '/', 'http://x').pathname)
  if (wanted === 'testharnessreport.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' })
    res.end('')
    return
  }
  const file = files.get(wanted)
  if (!file) {
    res.writeHead(404)
    res.end('nf')
    return
  }
  res.writeHead(200, {
    'Content-Type': file.endsWith('.js')
      ? 'text/javascript'
      : file.endsWith('.html')
        ? 'text/html'
        : 'application/octet-stream',
  })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(port, '127.0.0.1', r))
const shimPreload = `
;(function(){ try { delete AudioContext.prototype.audioWorklet } catch {} try { delete BaseAudioContext.prototype.audioWorklet } catch {} try { delete OfflineAudioContext.prototype.audioWorklet } catch {} })()
${shimSource}
installAudioWorkletPolyfill()
installAudioWorkletPolyfill()
;(function trySetup(){ if (typeof window.setup === 'function') { window.setup({ add_result_callback: r => window.__wptResults.push({name:r.name,status:r.status,message:r.message}), add_completion_callback: () => { window.__wptDone = true }, output:false }) } else setTimeout(trySetup, 0) })()
`
const profile = mkdtempSync(join(tmpdir(), 'wptdbg-'))
const chrome = spawn(
  `${process.env.HOME}/.vois/tools/chrome-sweep/browsers/83/chrome-mac/Chromium.app/Contents/MacOS/Chromium`,
  [
    '--remote-debugging-port=19999',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--headless=new',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank',
  ],
  { stdio: 'ignore' },
)
await new Promise((r) => setTimeout(r, 1500))
const targets = await (await fetch('http://127.0.0.1:19999/json')).json()
const wsUrl = targets.find((t) => t.type === 'page').webSocketDebuggerUrl
const ws = new WebSocket(wsUrl)
await new Promise((res, rej) => {
  ws.addEventListener('open', res)
  ws.addEventListener('error', rej)
})
let seq = 0
const pending = new Map()
const events = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(String(e.data))
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
  } else if (m.method) events.push(m)
})
const send = (m, p = {}) =>
  new Promise((res) => {
    const i = ++seq
    pending.set(i, res)
    ws.send(JSON.stringify({ id: i, method: m, params: p }))
  })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.result?.exceptionDetails)
    return { error: String(r.result.exceptionDetails.exception?.description || '').slice(0, 300) }
  return { value: r.result?.result?.value }
}
await send('Page.enable')
await send('Runtime.enable')
await send('Page.addScriptToEvaluateOnNewDocument', { source: shimPreload })
await send('Page.navigate', { url: `http://127.0.0.1:${port}/audioworklet-messageport.https.html` })
await new Promise((r) => setTimeout(r, 2000))
const st = await evaluate(`(() => {
  const out = { promise_test: typeof promise_test, results: (window.__wptResults || []).length }
  try { const c = new AudioContext(); out.ctxState = c.state; out.portType = typeof c.audioWorklet.port; out.portIsMP = c.audioWorklet.port instanceof MessagePort; window.ac = c } catch (e) { out.ctxErr = e.message }
  return JSON.stringify(out)
})()`)
console.log('page state:', st.value ?? st.error)
const add = await evaluate(
  `window.ac.audioWorklet.addModule('/processors/port-processor.js').then(() => 'add-ok').catch(e => 'add-FAIL ' + e.message)`,
)
console.log('addModule:', add.value)
await new Promise((r) => setTimeout(r, 1000))
const echo = await evaluate(`(() => {
  try {
    window.ac.audioWorklet.port.onmessage = e => { window.__gotecho = e.data }
    window.ac.audioWorklet.port.postMessage('ping')
    return 'posted'
  } catch (e) { return 'port-ERR ' + e.message }
})()`)
console.log('global port:', echo.value)
await new Promise((r) => setTimeout(r, 1500))
const got = await evaluate(
  'JSON.stringify({echo: window.__gotecho ?? "no-echo", results: window.__wptResults, done: window.__wptDone})',
)
console.log('final:', got.value)
const evs = events.filter(
  (x) => x.method === 'Runtime.exceptionThrown' || x.method === 'Runtime.consoleAPICalled',
)
console.log('ev total:', evs.length)
for (const e of evs.slice(-6))
  console.log(
    'ev:',
    (e.method === 'Runtime.exceptionThrown'
      ? String(e.params.exceptionDetails.exception?.description)
      : e.params.args.map((a) => a.value ?? '').join(' ')
    ).slice(0, 180),
  )
ws.close()
chrome.kill('SIGKILL')
server.close()
setTimeout(() => process.exit(0), 400)
