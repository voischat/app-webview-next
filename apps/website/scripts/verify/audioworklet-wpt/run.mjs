import { readFileSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename } from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { stripTypeScriptTypes } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const vendorDir = join(here, 'vendor')
const shimSource = stripTypeScriptTypes(
  readFileSync(join(here, '../../../node_modules/@vois/polyfill/dist/index.js'), 'utf8'),
).replace(/^export /gm, '')

const args = process.argv.slice(2)
const chromeFlag = args.indexOf('--chrome')
const CHROME =
  chromeFlag >= 0
    ? args[chromeFlag + 1]
    : process.env.CHROME_83 ||
      process.env.HOME +
        '/.vois/tools/chrome-sweep/browsers/83/chrome-mac/Chromium.app/Contents/MacOS/Chromium'

const TESTS = [
  'sanity.html',
  'audioworklet-messageport.https.html',
  'audioworkletnode-construction.https.html',
  'audioworklet-registerprocessor-called-on-globalthis.https.html',
  'audioworklet-throw-onmessage.https.html',
]

const REPORT_STUB = `
window.__wptResults = []
window.__wptDone = false
// The 2021-era harness registers callbacks via the exposed global functions;
// setup() properties named add_result_callback are silently ignored there.
add_result_callback((r) => window.__wptResults.push({ name: r.name, status: r.status, message: r.message }))
add_completion_callback((_tests, status) => { window.__wptDone = true; window.__wptStatus = status })
setup({ output: false })
`

const files = new Map()
function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collect(full)
    else files.set(basename(entry.name), { path: full })
  }
}
collect(vendorDir)

const sanityHtml = `<script src="/resources/testharness.js"></script>
<script src="/resources/testharnessreport.js"></script>
<script>test(() => {}, 'trivial-sync-test');</script>`
files.set('sanity.html', { html: sanityHtml })

const server = http.createServer((req, res) => {
  const wanted = basename(new URL(req.url ?? '/', 'http://x').pathname)
  if (wanted === 'testharnessreport.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' })
    res.end(REPORT_STUB)
    return
  }
  const file = files.get(wanted)
  if (!file) {
    res.writeHead(404)
    res.end('not found')
    return
  }
  const source = 'html' in file ? 'sanity.html' : file.path
  const type = source.endsWith('.js')
    ? 'text/javascript'
    : source.endsWith('.html')
      ? 'text/html'
      : 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type })
  res.end('html' in file ? file.html : readFileSync(file.path))
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
console.log('serving vendor on http://127.0.0.1:' + port)

const shimPreload = `
;(function () {
  try { delete AudioContext.prototype.audioWorklet } catch {}
  try { delete BaseAudioContext.prototype.audioWorklet } catch {}
  try { delete OfflineAudioContext.prototype.audioWorklet } catch {}
  const shimSrc = ${JSON.stringify(shimSource)}
  const install = new Function(shimSrc + '; return installAudioWorkletPolyfill;')()
  install()
})()
`

const profile = mkdtempSync(join(tmpdir(), 'audioworklet-wpt-'))
const chrome = spawn(
  CHROME,
  [
    '--remote-debugging-port=19971',
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--headless=new',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

let wsUrl = null
for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 300))
  try {
    const targets = await (await fetch('http://127.0.0.1:19971/json')).json()
    wsUrl = targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl
    if (wsUrl) break
  } catch {}
}
if (!wsUrl) {
  console.error('chrome CDP never came up')
  chrome.kill()
  process.exit(1)
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const ws = new WebSocket(wsUrl)
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true })
  ws.addEventListener('error', rej, { once: true })
})
let seq = 0
const pending = new Map()
const pageEvents = []
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(String(e.data))
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  } else if (
    msg.method === 'Runtime.exceptionThrown' ||
    msg.method === 'Runtime.consoleAPICalled'
  ) {
    pageEvents.push(msg)
  }
})
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.result?.exceptionDetails) {
    return {
      value: null,
      error: String(r.result.exceptionDetails.exception?.description || '').slice(0, 300),
    }
  }
  return { value: r.result?.result?.value }
}
await send('Runtime.enable')
await send('Page.enable')

await send('Page.addScriptToEvaluateOnNewDocument', { source: shimPreload })

const result = []
for (const test of TESTS) {
  console.log('')
  console.log('=== ' + test + ' ===')
  await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' + test })
  let status = null
  for (let i = 0; i < 40; i++) {
    await wait(500)
    const r = await evaluate('({ done: window.__wptDone, results: window.__wptResults || [] })')
    if (r.value && r.value.done) {
      status = r.value
      break
    }
  }
  if (!status) {
    const diag = await evaluate(`(() => {
      const ctxProbe = (() => {
        try {
          const c = new AudioContext()
          const portOk = c.audioWorklet.port instanceof MessagePort
          c.close()
          return portOk
        } catch (e) { return 'err:' + e.message }
      })()
      return {
        promise_test: typeof promise_test,
        add_result_callback: typeof add_result_callback,
        test: typeof test,
        shimPort: ctxProbe,
        results: typeof window.__wptResults + '/' + (window.__wptResults || []).length,
        done: window.__wptDone,
        globals: Object.keys(window)
          .filter((k) => /test|result|setup|completion/i.test(k))
          .slice(0, 20)
          .join(','),
      }
    })()`)
    console.log('TIMEOUT - page state:', JSON.stringify(diag.value ?? diag.error))
    for (const e of pageEvents.slice(-6)) {
      console.log(
        'page:',
        e.method === 'Runtime.exceptionThrown'
          ? 'EXC ' +
              String(e.params.exceptionDetails.exception?.description).slice(0, 220) +
              ' @ ' +
              String(e.params.exceptionDetails.url || '').slice(0, 120)
          : 'LOG ' +
              e.params.args
                .map((a) => a.value ?? a.description ?? '')
                .join(' ')
                .slice(0, 220),
      )
    }
    result.push({ test, ok: false, timeout: true })
    continue
  }
  const passes = status.results.filter((r) => r.status === 0).length
  const fails = status.results.filter((r) => r.status !== 0)
  for (const f of fails)
    console.log('FAIL:', f.name, '| status:', f.status, '| msg:', (f.message || '').slice(0, 220))
  console.log(passes + '/' + status.results.length + ' passed')
  result.push({ test, ok: fails.length === 0, passes, total: status.results.length, fails })
}

console.log('')
console.log('=== SUMMARY ===')
for (const r of result) {
  console.log(
    r.ok ? 'PASS' : 'FAIL',
    r.test,
    r.passes != null ? '(' + r.passes + '/' + r.total + ')' : '',
  )
}
const allOk = result.every((r) => r.ok)
console.log(allOk ? 'ALL WPT TESTS PASSED' : 'WPT FAILURES PRESENT')
ws.close()
chrome.kill('SIGKILL')
server.close()
setTimeout(() => process.exit(allOk ? 0 : 1), 300)
