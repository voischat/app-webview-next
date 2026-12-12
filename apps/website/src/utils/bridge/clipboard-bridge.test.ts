import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WriteClipboardRes } from '@vois/webview-bridge'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import {
  copyToClipboard,
  createNativeClipboard,
  type ClipboardBridge,
  type NativeClipboardSource,
} from './clipboard-bridge'

const imei = '861490079048881'

const gate = vi.hoisted(() => {
  let writeClipboard: boolean | 'unknown' = true
  return {
    native: true,
    get writeClipboard() {
      return writeClipboard
    },
    set writeClipboard(value: boolean | 'unknown') {
      writeClipboard = value
    },
  }
})

vi.mock('@vois/webview-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vois/webview-bridge')>()
  return { ...actual, isAndroid: () => gate.native, isIOS: () => false }
})

vi.mock('~/composables/useWebviewBridge', () => ({
  whenWebviewBridge: vi.fn(async () => ({
    request: vi.fn(async () => ({ errcode: 0, errmsg: '' })),
  })),
}))

vi.mock('~/utils/bridge/feature-bridge', () => ({
  featureSupported: (key: string) => (key === 'write-clipboard' ? gate.writeClipboard : 'unknown'),
}))

function bridgeDouble(answer: () => Promise<WriteClipboardRes>) {
  const request = vi.fn(answer)
  const bridge: ClipboardBridge = { request }
  return { bridge, request }
}

function source(
  whenReady: () => Promise<ClipboardBridge | undefined>,
  supported = () => true,
): NativeClipboardSource {
  return { supported, whenReady }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.mocked(whenWebviewBridge).mockClear()
  gate.native = true
  gate.writeClipboard = true
})

function stubBrowserClipboard(): ReturnType<typeof vi.fn> {
  const writeText = vi.fn(async () => {})
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  return writeText
}

describe('createNativeClipboard', () => {
  it('copies through the App and reports success', async () => {
    const { bridge, request } = bridgeDouble(() => Promise.resolve({ errcode: 0, errmsg: '' }))
    const write = createNativeClipboard(source(() => Promise.resolve(bridge)))

    await expect(write(imei)).resolves.toBe(true)
    expect(request).toHaveBeenCalledWith('write-clipboard', { text: imei })
  })

  it('declines without asking when the environment has no App clipboard', async () => {
    const whenReady = vi.fn(() => Promise.resolve(undefined))
    const write = createNativeClipboard(source(whenReady, () => false))

    await expect(write(imei)).resolves.toBe(false)
    expect(whenReady).not.toHaveBeenCalled()
  })

  it('declines on a build that dispatches no handler for the type', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ errcode: -1, errmsg: 'Unsupported type: write-clipboard' }),
    )
    const write = createNativeClipboard(source(() => Promise.resolve(bridge)))

    await expect(write(imei)).resolves.toBe(false)
  })

  it('declines when the request itself rejects', async () => {
    const { bridge } = bridgeDouble(() => Promise.reject(new Error('bridge tore down')))
    const write = createNativeClipboard(source(() => Promise.resolve(bridge)))

    await expect(write(imei)).resolves.toBe(false)
  })

  it('declines when the bridge never arrives, without waiting on it forever', async () => {
    vi.useFakeTimers()
    const write = createNativeClipboard(
      source(() => new Promise<undefined>(() => {})),
      1_000,
    )

    const copying = write(imei)
    await vi.advanceTimersByTimeAsync(1_000)

    await expect(copying).resolves.toBe(false)
  })
})

describe('copyToClipboard native gate', () => {
  it('hands the copy to the App only when the probe answers true', async () => {
    const browserWriteText = stubBrowserClipboard()

    await expect(copyToClipboard(imei)).resolves.toBe(true)

    expect(whenWebviewBridge).toHaveBeenCalledOnce()
    expect(browserWriteText).not.toHaveBeenCalled()
  })

  it('falls back to the browser clipboard while the probe is unknown', async () => {
    gate.writeClipboard = 'unknown'
    const browserWriteText = stubBrowserClipboard()

    await expect(copyToClipboard(imei)).resolves.toBe(true)

    expect(whenWebviewBridge).not.toHaveBeenCalled()
    expect(browserWriteText).toHaveBeenCalledWith(imei)
  })

  it('falls back to the browser clipboard when the probe answers false', async () => {
    gate.writeClipboard = false
    const browserWriteText = stubBrowserClipboard()

    await expect(copyToClipboard(imei)).resolves.toBe(true)

    expect(whenWebviewBridge).not.toHaveBeenCalled()
    expect(browserWriteText).toHaveBeenCalledWith(imei)
  })

  it('falls back to the browser clipboard on a plain browser UA', async () => {
    gate.native = false
    const browserWriteText = stubBrowserClipboard()

    await expect(copyToClipboard(imei)).resolves.toBe(true)

    expect(whenWebviewBridge).not.toHaveBeenCalled()
    expect(browserWriteText).toHaveBeenCalledWith(imei)
  })
})
