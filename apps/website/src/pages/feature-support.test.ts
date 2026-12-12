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

vi.mock('~/utils/bridge/feature-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/utils/bridge/feature-bridge')>()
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
    expect(items).toHaveLength(12)
    for (const text of items) expect(text).toContain('Supported')
    expect(items[0]).toContain('close-page')
    expect(items.at(-1)).toContain('navigate-to')
    expect(mounted?.host.textContent).toContain('simulated')

    const { probeFeatureSupport } = await import('~/utils/bridge/feature-bridge')
    expect(vi.mocked(probeFeatureSupport)).toHaveBeenCalledOnce()
  })

  it('renders the three states in catalog order with extra keys last', async () => {
    featureControl.mode = 'native'
    featureControl.state = {
      'close-page': true,
      'get-page-params': false,
      'custom-future-key': true,
    }
    await mountFeatureSupport()

    const items = rowTexts()
    expect(items).toHaveLength(13)
    expect(items[0]).toContain('Supported')
    expect(items[1]).toContain('Unsupported')
    expect(items[2]).toContain('Unknown')
    expect(items.at(-1)).toContain('custom-future-key')
    expect(mounted?.host.textContent).not.toContain('simulated')
  })

  it('renders unknown for every feature after a failed native probe', async () => {
    featureControl.mode = 'native'
    featureControl.state = {}
    await mountFeatureSupport()

    const items = rowTexts()
    expect(items).toHaveLength(12)
    for (const text of items) expect(text).toContain('Unknown')
    expect(mounted?.host.textContent).not.toContain('simulated')
  })
})
