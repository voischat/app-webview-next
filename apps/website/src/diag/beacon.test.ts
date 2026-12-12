// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'

const ENDPOINT = 'https://diag.voischat.cn/v2/client-diag/batch'
const FIXED_NOW = new Date('2026-06-01T12:00:00Z').getTime()
const FLUSH_INTERVAL_MS = 15000
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const DESKTOP_CLIENT = {
  platform: 'desktop',
  engine: 'blink',
  engineVersion: '131',
  osVersion: 'unknown',
}

const sendBeacon = vi.fn((_url: string, _payload: Blob) => true)
const fetchMock = vi.fn(() => Promise.resolve({ ok: true }))

function stubTransport(): void {
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: sendBeacon })
  vi.stubGlobal('fetch', fetchMock)
}

function enableProd(): void {
  vi.stubEnv('PROD', true)
  vi.stubEnv('VITE_DIAG_ENDPOINT', ENDPOINT)
  vi.stubEnv('APP_VERSION', '0.12.28')
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.useFakeTimers({ now: FIXED_NOW })
  stubTransport()
}

function sendCount(): number {
  return sendBeacon.mock.calls.length + fetchMock.mock.calls.length
}

async function sentEnvelope(callIndex: number): Promise<any> {
  return JSON.parse(await sendBeacon.mock.calls[callIndex][1].text())
}

function firePagehide(): void {
  window.dispatchEvent(new Event('pagehide'))
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
})

afterEach(() => {
  window.onerror = null
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('disabled beacon', () => {
  it('installs nothing outside a production build', async () => {
    stubTransport()
    const { installDiagBeacon } = await import('./beacon')
    installDiagBeacon()
    firePagehide()
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom' }))
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('x') }))
    expect(window.onerror).toBeNull()
    expect(window.__voisProdDiagEmit).toBeUndefined()
    expect(sendCount()).toBe(0)
  })

  it('stays inert without a non-empty https endpoint', async () => {
    vi.stubEnv('PROD', true)
    stubTransport()
    for (const endpoint of ['', 'http://diag.example.com/v2/x']) {
      vi.stubEnv('VITE_DIAG_ENDPOINT', endpoint)
      const { installDiagBeacon } = await import('./beacon')
      installDiagBeacon()
      firePagehide()
      expect(window.onerror).toBeNull()
      expect(window.__voisProdDiagEmit).toBeUndefined()
    }
    expect(sendCount()).toBe(0)
  })

  it('disables the whole session when the sampling roll loses', async () => {
    enableProd()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { installDiagBeacon } = await import('./beacon')
    installDiagBeacon()
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom' }))
    firePagehide()
    expect(window.onerror).toBeNull()
    expect(sendCount()).toBe(0)
  })

  it('drops emits that arrive before install', async () => {
    enableProd()
    const { emitProdDiagError } = await import('./beacon')
    emitProdDiagError(new Error('early'))
    firePagehide()
    expect(sendCount()).toBe(0)
  })
})

describe('enabled beacon', () => {
  it('flushes the scrubbed envelope at the threshold', async () => {
    enableProd()
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: DESKTOP_UA })
    window.location.hash = '#/devices/7?token=abc123'
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    emitProdDiagError(new Error('auth failed GET /v2/devices?token=abc123&page=2'))
    emitProdDiagError(new Error('second'))
    emitProdDiagError(new Error('third'))
    emitProdDiagError(new Error('fourth'))
    expect(sendBeacon).not.toHaveBeenCalled()
    window.dispatchEvent(new ErrorEvent('error', { message: 'render token=xyz broke' }))
    expect(sendBeacon).toHaveBeenCalledTimes(1)
    expect(sendBeacon.mock.calls[0][0]).toBe(ENDPOINT)
    const payload = await sentEnvelope(0)
    expect(payload.app).toBe('0.12.28')
    expect(payload.events).toHaveLength(5)
    expect(payload.events[0]).toEqual({
      type: 'error',
      errorSource: 'vue',
      message: 'auth failed GET /v2/devices?token=[redacted]&page=2',
      stack: expect.stringContaining('auth failed'),
      route: '/devices/7?token=[redacted]',
      ts: FIXED_NOW,
      app: '0.12.28',
      client: DESKTOP_CLIENT,
    })
    expect(payload.events[4]).toEqual({
      type: 'error',
      errorSource: 'window',
      message: 'render token=[redacted] broke',
      stack: '',
      route: '/devices/7?token=[redacted]',
      ts: FIXED_NOW,
      app: '0.12.28',
      client: DESKTOP_CLIENT,
    })
  })

  it('records unhandled rejections', async () => {
    enableProd()
    const { installDiagBeacon } = await import('./beacon')
    installDiagBeacon()
    window.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: new Error('rejection reason') }),
    )
    firePagehide()
    const payload = await sentEnvelope(0)
    expect(payload.events[0]).toMatchObject({
      errorSource: 'unhandledrejection',
      message: 'rejection reason',
    })
  })

  it('flushes on the 15s timer while the queue is non-empty', async () => {
    enableProd()
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    emitProdDiagError(new Error('lone failure'))
    expect(sendBeacon).not.toHaveBeenCalled()
    vi.advanceTimersByTime(14999)
    expect(sendBeacon).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(sendBeacon).toHaveBeenCalledTimes(1)
    const payload = await sentEnvelope(0)
    expect(payload.events).toHaveLength(1)
  })

  it('flushes the queue on pagehide', async () => {
    enableProd()
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    emitProdDiagError('string failure token=abc123')
    firePagehide()
    expect(sendBeacon).toHaveBeenCalledTimes(1)
    const payload = await sentEnvelope(0)
    expect(payload.events[0]).toMatchObject({
      errorSource: 'vue',
      message: 'string failure token=[redacted]',
    })
  })

  it('caps at 20 events and appends the dropped count on flush', async () => {
    enableProd()
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    for (let i = 0; i < 30; i += 1) {
      emitProdDiagError(new Error(`failure ${i}`))
    }
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    expect(sendBeacon).toHaveBeenCalledTimes(2)
    const payload = await sentEnvelope(1)
    expect(payload.events).toHaveLength(21)
    expect(payload.events[19]).toMatchObject({ errorSource: 'vue' })
    expect(payload.events[20]).toMatchObject({
      errorSource: 'dropped',
      message: '5 events dropped by the client cap',
    })
  })

  it('caps the stack at 1500 characters', async () => {
    enableProd()
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    const long = new Error('cap me')
    long.stack = 'a'.repeat(2000)
    emitProdDiagError(long)
    firePagehide()
    const payload = await sentEnvelope(0)
    expect(payload.events[0].stack).toHaveLength(1500)
  })

  it('falls back to fetch with keepalive when sendBeacon refuses', async () => {
    enableProd()
    sendBeacon.mockReturnValueOnce(false)
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    emitProdDiagError(new Error('fallback'))
    firePagehide()
    expect(sendBeacon).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, {
      method: 'POST',
      keepalive: true,
      body: expect.any(Blob),
    })
  })

  it('falls back to fetch when sendBeacon is unavailable', async () => {
    enableProd()
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: undefined })
    const { installDiagBeacon, emitProdDiagError } = await import('./beacon')
    installDiagBeacon()
    emitProdDiagError(new Error('no beacon'))
    firePagehide()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, {
      method: 'POST',
      keepalive: true,
      body: expect.any(Blob),
    })
  })
})
