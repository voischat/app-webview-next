import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const siteRoot = join(here, 'site')
const port = 18923
const cdpPort = 18924
const chrome =
  process.env.CHROME_70 ||
  `${process.env.HOME}/.vois/tools/chrome-sweep/browsers/70/chrome-mac/Chromium.app/Contents/MacOS/Chromium`

const MIME = {
  '.js': 'application/javascript',
  '.wasm': 'application/wasm',
}

const indexHtml = `<!doctype html><script type="module">
window.PROBE_DONE = false
window.PROBE_RESULT = null
window.PROBE_ERROR = null
run().then(r => { window.PROBE_RESULT = r; window.PROBE_DONE = true }).catch(e => { window.PROBE_ERROR = String(e && e.stack || e); window.PROBE_RESULT = window.__probePartial; window.PROBE_DONE = true })

async function run() {
  const r = { _steps: [], _stepErrors: {} }
  window.__probePartial = r
  const step = async (name, fn) => { try { await fn(); r._steps.push(name) } catch (e) { r._steps.push(name + '!'); r._stepErrors[name] = String(e && e.message || e).slice(0, 120) } }
  await step('audio-context-sample-rate-option', async () => {
    const ctx = new AudioContext({ sampleRate: 16000 })
    r.ctxActualSampleRate = ctx.sampleRate
    r.ctxState = ctx.state
    r.audioWorkletAvailable = !!ctx.audioWorklet
    window.__probeCtx = ctx
  })

  await step('recorder-worklet-add-module', async () => {
    const ctx = window.__probeCtx
    const recorderSrc = await (await fetch('/weila_recorder.worklet.iife.js')).text()
    r.recorderSrcBytes = recorderSrc.length
    const attempts = []
    const tryAdd = async (name, url) => {
      try { await ctx.audioWorklet.addModule(url); attempts.push(name + ':ok'); return true }
      catch (e) { attempts.push(name + ':' + ((e && e.name) || String(e).slice(0, 40)) + ' ' + String(e && e.message || '').slice(0, 60)); return false }
    }
    const blobUrl = URL.createObjectURL(new Blob([recorderSrc], { type: 'application/javascript' }))
    const blobOk = await tryAdd('blob', blobUrl)
    let httpOk = false
    if (!blobOk) httpOk = await tryAdd('http', '/weila_recorder.worklet.iife.js')
    r.addModuleAttempts = attempts
    r.recorderWorkletLoaded = blobOk || httpOk
  })

  await step('player-worklet-add-module', async () => {
    const playerSrc = await (await fetch('/weila_player.worklet.iife.js')).text()
    const playerUrl = URL.createObjectURL(new Blob([playerSrc], { type: 'application/javascript' }))
    await window.__probeCtx.audioWorklet.addModule(playerUrl)
    r.playerWorkletLoaded = true
  })

  await step('recorder-worklet-node-open', async () => {
    const ctx = window.__probeCtx
    const node = new AudioWorkletNode(ctx, 'weila_recorder_processor')
    r.recorderNodeCreated = true
    const openRsp = new Promise((resolve) => {
      const timer = setTimeout(() => resolve('TIMEOUT_2S'), 2000)
      node.port.onmessage = (e) => {
        const d = e.data || {}
        if (d.event === 1 || d.event === 5) { clearTimeout(timer); resolve(JSON.stringify(d)) }
      }
    })
    node.port.postMessage({ event: 0, data: { sampleRate: 16000 } })
    r.recorderOpenRsp = await openRsp
    node.port.postMessage({ event: 2 })
  })

  await step('opus-wasm-streaming-instantiate', async () => {
    const wasmBytes = await (await fetch('/opuslibs.wasm')).arrayBuffer()
    r.wasmBytes = wasmBytes.byteLength
    try {
      const streaming = await WebAssembly.instantiateStreaming(new Response(wasmBytes.slice(0), { headers: { 'content-type': 'application/wasm' } }))
      r.wasmStreamingOk = true
      r.wasmExportCount = Object.keys(streaming.instance.exports).length
    } catch (e) {
      r.wasmStreamingError = String(e && e.message || e).slice(0, 140)
      const mod = new WebAssembly.Module(wasmBytes)
      r.wasmCompileOk = true
    }
  })

  await step('get-user-media-audio-track', async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      r.gumAudioTracks = stream.getAudioTracks().length
      stream.getTracks().forEach(t => t.stop())
    } catch (e) {
      r.gumErrorName = (e && e.name) || String(e).slice(0, 60)
    }
  })

  await step('decode-audio-data-promise-form', async () => {
    try {
      const wav = new Uint8Array([0x52,0x49,0x46,0x46,0x24,0,0,0,0x57,0x41,0x56,0x45,0x66,0x6d,0x74,0x20,0x10,0,0,0,1,0,1,0,0x40,0x1f,0,0,0x40,0x1f,0,0,1,0,8,0,0x64,0x61,0x74,0x61,0,0,0,0])
      await window.__probeCtx.decodeAudioData(wav.buffer)
      r.decodeAudioDataPromise = 'ok'
    } catch (e) {
      r.decodeAudioDataPromise = String(e).slice(0, 120)
    }
  })

  await window.__probeCtx.close().catch(() => {})
  return r
}
</script>`

const server = createServer(async (req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(indexHtml)
    return
  }
  const path = req.url.split('?')[0]
  try {
    const body = await readFile(join(siteRoot, path))
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end('not found')
  }
})
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))

const chromeProc = spawn(
  chrome,
  [
    `--remote-debugging-port=${cdpPort}`,
    '--headless',
    '--no-first-run',
    '--no-default-browser-check',
    '--user-data-dir=' + join(here, 'profile'),
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--lang=zh-CN',
    `http://127.0.0.1:${port}/`,
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)
let chromeLog = ''
chromeProc.stdout.on('data', (d) => {
  chromeLog += d
})
chromeProc.stderr.on('data', (d) => {
  chromeLog += d
})

async function cdpJson(pathname) {
  const res = await fetch(`http://127.0.0.1:${cdpPort}${pathname}`)
  return res.json()
}
let targets = null
for (let i = 0; i < 60; i++) {
  try {
    targets = await cdpJson('/json')
    if (targets.some((t) => t.type === 'page')) break
  } catch {}
  await new Promise((r) => setTimeout(r, 250))
}
if (!targets) throw new Error('chrome did not start:\n' + chromeLog.slice(-1500))
const page = targets.find((t) => t.type === 'page')

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
})
let msgId = 0
const pending = new Map()
ws.onmessage = (e) => {
  const data = JSON.parse(String(e.data))
  if (data.id && pending.has(data.id)) {
    pending.get(data.id)(data)
    pending.delete(data.id)
  }
}
function send(method, params = {}) {
  const id = ++msgId
  return new Promise((resolve) => {
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })
}
async function evalJs(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (res.result?.exceptionDetails)
    throw new Error('page exception: ' + JSON.stringify(res.result.exceptionDetails).slice(0, 600))
  return res.result?.result?.value
}

let result,
  probeError,
  waited = 0
while (waited < 20000) {
  const done = await evalJs('window.PROBE_DONE === true')
  if (done) {
    probeError = await evalJs('window.PROBE_ERROR')
    result = await evalJs('window.PROBE_RESULT')
    break
  }
  await new Promise((r) => setTimeout(r, 250))
  waited += 250
}

console.log(
  JSON.stringify(
    { engine: 'Chromium 70 headless, fake media device', probeError, result },
    null,
    2,
  ),
)

chromeProc.kill('SIGKILL')
server.close()
ws.close()
process.exit(0)
