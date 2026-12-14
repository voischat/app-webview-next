import { describe, expect, it, vi } from 'vite-plus/test'

const request = vi.fn(() =>
  Promise.resolve({ errcode: 0, errmsg: '', data: { features: { 'open-session': true } } }),
)

vi.mock('@vois/webview-bridge', () => ({
  isAndroid: () => true,
  isIOS: () => false,
  isSupportBridge: () => true,
}))
vi.mock('~/composables/useWebviewBridge', () => ({
  whenWebviewBridge: () => Promise.resolve({ request }),
}))
vi.mock('~/composables/useWebviewDebug', () => ({
  isWebviewDebug: () => false,
  isFeatureSimulationEnabled: () => true,
}))

const { APP_FEATURES, featureSupported, probeFeatureSupport } = await import('./feature-bridge')

describe('feature-bridge singleton', () => {
  it('fires the probe from the module accessor in a native shell', async () => {
    await probeFeatureSupport()

    expect(request).toHaveBeenCalledWith('get-feature-support', { features: APP_FEATURES })
    expect(featureSupported('open-session')).toBe(true)
    expect(featureSupported('navigate-to')).toBe(false)
  })
})
