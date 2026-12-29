// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'

const mocks = vi.hoisted(() => ({ isWebviewDebug: vi.fn(() => false) }))

vi.mock('~/composables/useWebviewDebug', () => ({ isWebviewDebug: mocks.isWebviewDebug }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
  mocks.isWebviewDebug.mockReset()
  mocks.isWebviewDebug.mockImplementation(() => false)
})

async function load() {
  return import('./usePasswordLogin')
}

function jsonResponse(status: number): Response {
  return new Response('{}', { status, headers: { 'content-type': 'application/json' } })
}

describe('passwordLoginAvailable', () => {
  it('is available when the host answers the bridge-auth endpoint with JSON', async () => {
    vi.stubEnv('DEV', false)
    const fetch = vi.fn(async () => jsonResponse(401))
    vi.stubGlobal('fetch', fetch)

    const { passwordLoginAvailable } = await load()

    await expect(passwordLoginAvailable()).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledWith('/__vois-bridge/access-token', {
      headers: { accept: 'application/json' },
    })
  })

  it('is unavailable when the host falls back to the SPA HTML', async () => {
    vi.stubEnv('DEV', false)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
      ),
    )

    const { passwordLoginAvailable } = await load()

    await expect(passwordLoginAvailable()).resolves.toBe(false)
  })

  it('is unavailable when the probe cannot reach the host', async () => {
    vi.stubEnv('DEV', false)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )

    const { passwordLoginAvailable } = await load()

    await expect(passwordLoginAvailable()).resolves.toBe(false)
  })

  it('runs one probe for every caller', async () => {
    vi.stubEnv('DEV', false)
    const fetch = vi.fn(async () => jsonResponse(200))
    vi.stubGlobal('fetch', fetch)

    const { passwordLoginAvailable } = await load()
    await Promise.all([passwordLoginAvailable(), passwordLoginAvailable()])

    expect(fetch).toHaveBeenCalledOnce()
  })

  it('answers true in dev without probing', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    const { passwordLoginAvailable } = await load()

    await expect(passwordLoginAvailable()).resolves.toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('answers true on a debug webview build without probing', async () => {
    vi.stubEnv('DEV', false)
    mocks.isWebviewDebug.mockImplementation(() => true)
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    const { passwordLoginAvailable } = await load()

    await expect(passwordLoginAvailable()).resolves.toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })
})
