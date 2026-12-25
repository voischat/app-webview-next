// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { setFeatureOverride, setSimulatedFeatureOverrides } from '~/bridge/feature-bridge'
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

const setDebugFeatureOverride = vi.hoisted(() => vi.fn())

vi.mock('~/bridge/debug-feature-support', () => ({
  setDebugFeatureOverride,
}))

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  featureControl.mode = null
  featureControl.state = null
  shell.native = false
  shell.debug = false
  shell.simulationEnabled = true
  setSimulatedFeatureOverrides({})
  vi.mocked(setDebugFeatureOverride).mockClear()
})

function rowTexts(): string[] {
  return [...(mounted?.host.querySelectorAll('ul.panel > li') ?? [])].map(
    (row) => row.textContent ?? '',
  )
}

function rowButtons(): HTMLButtonElement[][] {
  return [...(mounted?.host.querySelectorAll('ul.panel > li') ?? [])].map((row) => [
    ...row.querySelectorAll('button'),
  ])
}

function rowButton(row: number, ariaLabel: string): HTMLButtonElement {
  const button = rowButtons()[row]?.find((el) => el.getAttribute('aria-label') === ariaLabel)
  expect(button, `segment ${ariaLabel} on row ${row}`).toBeDefined()
  return button!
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

  it('renders per-item override segments for catalog rows on a debug native WebView', async () => {
    shell.native = true
    shell.debug = true
    featureControl.mode = 'simulated'
    featureControl.state = { 'open-session': true, 'custom-future-key': true }
    await mountFeatureSupport()

    const buttons = rowButtons()
    expect(buttons).toHaveLength(4)
    for (const row of buttons.slice(0, 3)) expect(row).toHaveLength(3)
    expect(buttons[3]).toHaveLength(0)
    expect(rowButton(0, 'Follow the real native state').textContent).toContain('Follow')
    expect(rowButton(0, 'Simulate as supported').textContent).toContain('Sim on')
    expect(rowButton(0, 'Simulate as unsupported').textContent).toContain('Sim off')
  })

  it('hides the override segments when the debug simulation is off', async () => {
    shell.native = true
    shell.debug = true
    shell.simulationEnabled = false
    featureControl.mode = 'native'
    featureControl.state = {}
    await mountFeatureSupport()

    for (const row of rowButtons()) expect(row).toHaveLength(0)
  })

  it('marks the persisted override segment selected', async () => {
    shell.native = true
    shell.debug = true
    setFeatureOverride('open-session', false)
    featureControl.mode = 'simulated'
    featureControl.state = {}
    await mountFeatureSupport()

    expect(rowButton(0, 'Simulate as unsupported').classList.contains('chip-selected')).toBe(true)
    expect(rowButton(0, 'Follow the real native state').classList.contains('chip-selected')).toBe(
      false,
    )
    expect(rowButton(1, 'Follow the real native state').classList.contains('chip-selected')).toBe(
      true,
    )
  })

  it('routes a segment click through setDebugFeatureOverride', async () => {
    shell.native = true
    shell.debug = true
    featureControl.mode = 'simulated'
    featureControl.state = {}
    await mountFeatureSupport()

    rowButton(1, 'Simulate as supported').click()
    expect(setDebugFeatureOverride).toHaveBeenCalledWith('get-feature-support', true)

    rowButton(2, 'Follow the real native state').click()
    expect(setDebugFeatureOverride).toHaveBeenCalledWith('navigate-to', null)
  })

  it('exposes full feature text as titles and wraps the override segment row', async () => {
    shell.native = true
    shell.debug = true
    featureControl.mode = 'simulated'
    featureControl.state = { 'open-session': true }
    await mountFeatureSupport()

    const label = mounted?.host.querySelector('ul.panel > li span.truncate')
    expect(label?.getAttribute('title')).toBe('Open chat')
    const key = mounted?.host.querySelector('ul.panel > li span.font-mono')
    expect(key?.getAttribute('title')).toBe('open-session')
    expect(key?.classList.contains('truncate')).toBe(true)
    const controls = mounted?.host.querySelector('ul.panel > li [class~="space-x-1"]')
    expect(controls?.classList.contains('flex-wrap')).toBe(true)
  })
})
