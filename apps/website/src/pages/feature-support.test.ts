// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import FeatureSupportPage from './feature-support.vue'

const featureControl = vi.hoisted(() => {
  let mode: 'native' | 'simulated' | null = null
  let state: Record<string, boolean> | null = null
  return {
    get mode() {
      return mode
    },
    set mode(value: 'native' | 'simulated' | null) {
      mode = value
    },
    get state() {
      return state
    },
    set state(value: Record<string, boolean> | null) {
      state = value
    },
  }
})

const shell = vi.hoisted(() => ({
  native: false,
  debug: false,
  simulationEnabled: true,
}))

vi.mock('@vois/webview-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vois/webview-bridge')>()
  return { ...actual, isAndroid: () => shell.native, isIOS: () => false }
})

vi.mock('~/composables/useWebviewDebug', () => ({
  isWebviewDebug: () => shell.debug,
  isFeatureSimulationEnabled: () => shell.simulationEnabled,
  setFeatureSimulation: (enabled: boolean) => {
    shell.simulationEnabled = enabled
  },
}))

vi.mock('~/bridge/feature-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/bridge/feature-bridge')>()
  return {
    ...actual,
    probeFeatureSupport: vi.fn(async () => {}),
    featureMode: () => featureControl.mode ?? actual.featureMode(),
    featureState: () => featureControl.state ?? actual.featureState(),
  }
})

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  featureControl.mode = null
  featureControl.state = null
  shell.native = false
  shell.debug = false
  shell.simulationEnabled = true
})

function rowTexts(): string[] {
  return [...(mounted?.host.querySelectorAll('ul.panel > li') ?? [])].map(
    (row) => row.textContent ?? '',
  )
}

async function mountFeatureSupport(): Promise<void> {
  mounted = await mountPage(FeatureSupportPage, {
    path: '/feature-support',
    url: '/feature-support',
    name: '/feature-support',
  })
  await flush()
}

describe('feature-support page', () => {
  it('defaults a non-native webview to simulated support with a banner', async () => {
    await mountFeatureSupport()

    const items = rowTexts()
    expect(items).toHaveLength(3)
    for (const text of items) expect(text).toContain('Supported')
    expect(items[0]).toContain('open-session')
    expect(items.at(-1)).toContain('navigate-to')
    expect(mounted?.host.textContent).toContain('simulated')

    const { probeFeatureSupport } = await import('~/bridge/feature-bridge')
    expect(vi.mocked(probeFeatureSupport)).toHaveBeenCalledOnce()
  })

  it('names a native WebView on the debug server instead of calling it non-native', async () => {
    shell.native = true
    shell.debug = true
    featureControl.mode = 'simulated'
    featureControl.state = { 'open-session': true }
    await mountFeatureSupport()

    const text = mounted?.host.textContent ?? ''
    expect(text).toContain("debug server's native WebView")
    expect(text).not.toContain('outside a native app WebView')
  })

  it('shows the real-native note when the debug simulation is off', async () => {
    shell.native = true
    shell.debug = true
    shell.simulationEnabled = false
    featureControl.mode = 'native'
    featureControl.state = {}
    await mountFeatureSupport()

    const text = mounted?.host.textContent ?? ''
    expect(text).toContain('Debug simulation is off')
    expect(text).not.toContain('outside a native app WebView')
    for (const row of rowTexts()) expect(row).toContain('Unknown')
  })

  it('renders the three states in catalog order with extra keys last', async () => {
    featureControl.mode = 'native'
    featureControl.state = {
      'open-session': true,
      'navigate-to': false,
      'custom-future-key': true,
    }
    await mountFeatureSupport()

    const items = rowTexts()
    expect(items).toHaveLength(4)
    expect(items[0]).toContain('Supported')
    expect(items[1]).toContain('Unknown')
    expect(items[2]).toContain('Unsupported')
    expect(items.at(-1)).toContain('custom-future-key')
    expect(mounted?.host.textContent).not.toContain('simulated')
  })

  it('renders unknown for every feature after a failed native probe', async () => {
    featureControl.mode = 'native'
    featureControl.state = {}
    await mountFeatureSupport()

    const items = rowTexts()
    expect(items).toHaveLength(3)
    for (const text of items) expect(text).toContain('Unknown')
    expect(mounted?.host.textContent).not.toContain('simulated')
  })
})
