import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { expect, test, vi } from 'vite-plus/test'

const source = readFileSync(new URL('./debug-client-bridge.js', import.meta.url), 'utf8')

const HTML =
  '<!doctype html><html><head></head><body><button id="go" class="cta">go</button></body></html>'

interface PostedBreadcrumb {
  at: number
  gesture: string
  targetPath: string
  route: string
}

interface PostedEvent {
  type: string
  clientId?: string
  args?: string[]
  event?: string
  gesture?: string
  targetPath?: string
  x?: number
  y?: number
  route?: string
  message?: string
  stack?: string
  errorSource?: string
  trail?: PostedBreadcrumb[]
}

interface GestureProps {
  clientX?: number
  clientY?: number
  reason?: { message: string; stack: string }
}

interface DiagWindow {
  __voisDebugCapture?: string
  __voisDebugClientId?: string
  __voisDiagEmitError?: (payload: { errorSource: string; message: string; stack: string }) => void
  onerror?: (
    message: Event | string,
    source?: string,
    line?: number,
    column?: number,
    error?: Error,
  ) => void
  fetch?: (path: string, init: { body: string }) => Promise<{ ok: boolean }>
}

interface Boot {
  dom: JSDOM
  posted: PostedEvent[]
  listenerTypes: string[]
  dispatch: (target: EventTarget, type: string, props?: GestureProps) => void
  win: DiagWindow
  doc: Document
}

function boot(pageUrl: string): Boot {
  const dom = new JSDOM(HTML, { url: pageUrl, runScripts: 'dangerously' })
  // SAFETY: the jsdom.d.ts shim declares window as the DOM Window interface; DiagWindow lists the members this test reads through the handle.
  const win = dom.window as DiagWindow
  const posted: PostedEvent[] = []
  win.fetch = vi.fn((_path: string, init: { body: string }) => {
    // SAFETY: sendEvent serializes exactly one debug event JSON object per POST body.
    posted.push(JSON.parse(init.body) as PostedEvent)
    return Promise.resolve({ ok: true })
  })
  const listenerTypes: string[] = []
  const originalAdd = dom.window.addEventListener.bind(dom.window)
  dom.window.addEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    listenerTypes.push(type)
    originalAdd(type, listener, options)
  }

  const inject = (code: string) => {
    const script = dom.window.document.createElement('script')
    script.textContent = code
    dom.window.document.head.appendChild(script)
  }
  inject('var voisFullDebugClientSource = ""')
  inject(source)

  const dispatch = (target: EventTarget, type: string, props: GestureProps = {}) => {
    const event = dom.window.document.createEvent('Event')
    event.initEvent(type, true, true)
    Object.assign(event, props)
    target.dispatchEvent(event)
  }
  return { dom, posted, listenerTypes, dispatch, win, doc: dom.window.document }
}

function byType(posted: PostedEvent[], type: string): PostedEvent[] {
  return posted.filter((event) => event.type === type)
}

test('bridge mode installs only the bridge listener and posts only the load marker', () => {
  const { posted, listenerTypes, win } = boot('http://localhost:3021/#/login?capture=bridge')
  expect(win.__voisDebugCapture).toBe('bridge')
  expect(listenerTypes).toEqual(['vois-webview-debug'])
  expect(win.__voisDiagEmitError).toBeUndefined()
  expect(posted).toHaveLength(1)
  expect(posted[0]).toMatchObject({ type: 'lifecycle', event: 'load' })
})

test('every posted event carries the same clientId in both modes', () => {
  const bridge = boot('http://localhost:3021/#/login?capture=bridge')
  expect(bridge.win.__voisDebugClientId).toEqual(expect.any(String))
  expect(bridge.posted[0]).toMatchObject({ clientId: bridge.win.__voisDebugClientId })

  const full = boot('http://localhost:3021/#/devices')
  full.dispatch(full.doc.getElementById('go')!, 'pointerdown')
  const fullId = full.win.__voisDebugClientId
  expect(fullId).toEqual(expect.any(String))
  for (const event of full.posted) expect(event.clientId).toBe(fullId)
})

test('credential values in routes are redacted before posting', () => {
  const { posted, dispatch, doc } = boot('http://localhost:3021/#/?access-token=' + 'e2etoken42')
  dispatch(doc.getElementById('go')!, 'click')
  const gestures = byType(posted, 'gesture')
  expect(gestures[0]?.route).toBe('#/?access-token=<redacted>')
})

test('JSON strings inside events are unwrapped and redacted', async () => {
  const { posted, win } = boot('http://localhost:3021/#/devices')
  const fakeToken = 'a1b2c3d4'.repeat(4)
  const inner = JSON.stringify({
    data: { 'access-token': fakeToken, 'wxpay-appid': 'wx4cc2b3ab0de3dd13' },
  })
  const consoleBody = JSON.stringify({
    type: 'console',
    args: [JSON.stringify({ responseData: inner })],
  })
  await win.fetch?.('/__debug/events', { body: consoleBody })
  const postedConsole = byType(posted, 'console')
  expect(postedConsole).toHaveLength(1)
  const args = postedConsole[0]?.args ?? []
  expect(args[0]).not.toContain(fakeToken)
  expect(args[0]).not.toContain('wx4cc2b3ab0de3dd13')
  expect(args[0]).toContain('<redacted>')
})

test('the fetch wrapper injects clientId only on the events endpoint', async () => {
  const { posted, win } = boot('http://localhost:3021/#/devices')
  await win.fetch?.('/__debug/events', { body: '{"type":"probe"}' })
  await win.fetch?.('/v2/user/get-my-user-info', { body: '{"type":"probe2"}' })

  expect(byType(posted, 'probe')).toMatchObject([{ clientId: win.__voisDebugClientId }])
  expect(byType(posted, 'probe2')).toEqual([{ type: 'probe2' }])
})

test('full mode records gestures as events with a target path, coords, and route', () => {
  const { posted, dispatch, doc, win } = boot('http://localhost:3021/#/devices')
  expect(win.__voisDebugCapture).toBe('full')

  dispatch(doc.getElementById('go')!, 'pointerdown', { clientX: 5, clientY: 9 })
  dispatch(doc.getElementById('go')!, 'click')

  const gestures = byType(posted, 'gesture')
  expect(gestures).toHaveLength(2)
  expect(gestures[0]).toMatchObject({
    gesture: 'pointerdown',
    targetPath: 'button#go.cta > body > html',
    x: 5,
    y: 9,
    route: '#/devices',
  })
  expect(gestures[1]).toMatchObject({ gesture: 'click', targetPath: 'button#go.cta > body > html' })
})

test('full mode throttles scroll bursts to one trailing event', async () => {
  const { posted, dispatch, doc } = boot('http://localhost:3021/#/devices')
  dispatch(doc, 'scroll')
  dispatch(doc, 'scroll')
  dispatch(doc, 'scroll')
  await new Promise((resolve) => setTimeout(resolve, 350))
  dispatch(doc, 'scroll')
  await new Promise((resolve) => setTimeout(resolve, 350))

  const scrolls = byType(posted, 'gesture').filter((event) => event.gesture === 'scroll')
  expect(scrolls).toHaveLength(2)
  expect(scrolls[0]?.targetPath).toBe('#document')
})

test('full mode emits window errors with source, route, and the gesture trail', () => {
  const { posted, dispatch, doc, win } = boot('http://localhost:3021/#/login')
  dispatch(doc.getElementById('go')!, 'pointerdown')

  win.onerror?.(
    'Cannot read id of undefined',
    'app.js',
    1,
    2,
    Object.assign(new Error('unused'), {
      stack: 'Error: Cannot read id of undefined\n    at login (app.js:1:2)',
    }),
  )

  const errors = byType(posted, 'error')
  expect(errors).toHaveLength(1)
  expect(errors[0]).toMatchObject({
    errorSource: 'window',
    message: 'Cannot read id of undefined',
    route: '#/login',
    stack: 'Error: Cannot read id of undefined\n    at login (app.js:1:2)',
  })
  expect(errors[0]?.trail).toEqual([
    {
      gesture: 'pointerdown',
      targetPath: 'button#go.cta > body > html',
      route: '#/login',
      at: expect.any(Number),
    },
  ])
})

test('full mode emits unhandledrejection and the vue hook as error sources', () => {
  const { posted, dispatch, doc, win } = boot('http://localhost:3021/#/chat')
  dispatch(doc, 'unhandledrejection', {
    reason: { message: 'bad promise', stack: 'at p (x.js:9:1)' },
  })
  win.__voisDiagEmitError?.({
    errorSource: 'vue',
    message: 'render failed',
    stack: 'at c (y.js:3:1)',
  })
  const errors = byType(posted, 'error')
  expect(errors).toHaveLength(2)
  expect(errors[0]).toMatchObject({
    errorSource: 'unhandledrejection',
    message: 'bad promise',
    route: '#/chat',
  })
  expect(errors[1]).toMatchObject({ errorSource: 'vue', message: 'render failed' })
})

test('full mode caps the emitted trail at 20 breadcrumbs', () => {
  const { posted, dispatch, doc, win } = boot('http://localhost:3021/#/list')
  const button = doc.getElementById('go')!
  for (let i = 0; i < 25; i++) dispatch(button, 'pointerdown')
  win.onerror?.('late boom', 'app.js', 1, 1)

  expect(byType(posted, 'gesture')).toHaveLength(25)
  const errors = byType(posted, 'error')
  expect(errors).toHaveLength(1)
  expect(errors[0]?.trail).toHaveLength(20)
})

test('full mode coalesces identical errors and flushes the repeat count on pagehide', () => {
  const { posted, dispatch, doc, win } = boot('http://localhost:3021/#/login')
  win.onerror?.('repeat boom', 'app.js', 1, 1)
  win.onerror?.('repeat boom', 'app.js', 1, 1)
  win.onerror?.('repeat boom', 'app.js', 1, 1)
  win.onerror?.('other boom', 'app.js', 2, 2)

  const errors = byType(posted, 'error')
  expect(errors).toHaveLength(2)
  expect(errors[0]).toMatchObject({
    errorSource: 'window',
    message: 'repeat boom',
    repeatCount: 1,
  })
  expect(errors[1]).toMatchObject({ message: 'other boom', repeatCount: 1 })

  dispatch(doc, 'pagehide')
  const flushed = byType(posted, 'error')
  expect(flushed).toHaveLength(3)
  expect(flushed[2]).toMatchObject({ message: 'repeat boom', repeatCount: 3 })
})
