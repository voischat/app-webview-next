import { afterEach, describe, expect, it, vi } from 'vite-plus/test'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function load() {
  return import('./usePasswordLogin')
}

describe('passwordLoginAvailable', () => {
  it('is available when the host answers the bridge-auth endpoint with JSON', async () => {
    const fetch = vi.fn(
      async () =>
        new Response('{}', { status: 401, headers: { 'content-type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetch)

    const { passwordLoginAvailable } = await load()
    await expect(passwordLoginAvailable()).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledWith('/__vois-bridge/access-token', {
      headers: { accept: 'application/json' },
    })
  })

  it('is unavailable when the host falls back to the SPA HTML', async () => {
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
    const fetch = vi.fn(
      async () => new Response('{}', { headers: { 'content-type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetch)

    const { passwordLoginAvailable } = await load()
    await Promise.all([passwordLoginAvailable(), passwordLoginAvailable()])
    expect(fetch).toHaveBeenCalledOnce()
  })
})
