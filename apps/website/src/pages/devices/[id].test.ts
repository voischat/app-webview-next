// @vitest-environment jsdom
import { useQueryCache } from '@pinia/colada'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { Device } from '~/api/device'
import DetailPage from './[id].vue'

const navigation = vi.hoisted(() => ({ goBack: vi.fn() }))

vi.mock('~/composables/usePageBack', () => ({
  usePageBack: () => navigation,
}))

const featureFlag = vi.hoisted(() => {
  let openSession: boolean | 'unknown' = 'unknown'
  return {
    get openSession() {
      return openSession
    },
    set openSession(value: boolean | 'unknown') {
      openSession = value
    },
  }
})

vi.mock('~/bridge/feature-bridge', () => ({
  probeFeatureSupport: vi.fn(async () => {}),
  featureSupported: (key: string) => (key === 'open-session' ? featureFlag.openSession : 'unknown'),
}))

const apiMocks = vi.hoisted(() => ({
  getDeviceDetail: vi.fn(),
  getEmergencyContacts: vi.fn(),
  unbindDevice: vi.fn(),
  updateDeviceAvatar: vi.fn(),
  updateDeviceNick: vi.fn(),
  updateDeviceShareLocation: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

vi.mock('~/composables/useWechatRenewPayment', () => ({
  renewPayParams: () => ({ pkgName: '', wxpayAppId: '' }),
  useWechatRenewPayment: () => ({
    state: { value: { kind: 'idle' } },
    start: vi.fn(async () => {}),
    payOrder: vi.fn(async () => {}),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}))

const DEVICE: Device = {
  userId: 1848581,
  userNum: 'WL',
  nick: 'WL',
  avatar: '',
  product: '',
  imei: '',
  version: '',
  sdkVersion: '',
  activatedAt: '',
  online: true,
  battery: 0,
  shareLocation: false,
  locationSupport: true,
  reminderSupport: true,
  emergencySupport: true,
  simCard: null,
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  featureFlag.openSession = 'unknown'
  for (const mock of Object.values(apiMocks)) mock.mockReset()
})

function chatButton(): HTMLButtonElement | null {
  return mounted?.host.querySelector<HTMLButtonElement>('footer button.btn-primary') ?? null
}

function mainPaddingClasses(): string[] {
  const main = mounted?.host.querySelector<HTMLElement>('main')
  return main ? [...main.classList] : []
}

async function mountDetail(): Promise<MountedPage> {
  apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
  apiMocks.getEmergencyContacts.mockResolvedValue({
    quota: { friendMax: 10, phoneMax: 10 },
    contacts: [],
  })
  mounted = await mountPage(DetailPage, {
    path: '/devices/:id',
    url: '/devices/1848581',
    name: '/devices/[id]',
  })
  await flush()
  await flush()
  return mounted
}

describe('device detail chat CTA visibility', () => {
  it('hides the CTA when the probe cannot answer (unknown)', async () => {
    featureFlag.openSession = 'unknown'
    await mountDetail()

    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).not.toContain('pb-28')
  })

  it('shows the CTA only when open-session is explicitly supported', async () => {
    featureFlag.openSession = true
    await mountDetail()

    expect(chatButton()).not.toBeNull()
    expect(mainPaddingClasses()).toContain('pb-28')
  })

  it('hides the CTA and its reserved space when open-session is unsupported', async () => {
    featureFlag.openSession = false
    await mountDetail()

    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).not.toContain('pb-28')
  })
})

describe('device unbind', () => {
  it('drops the unbound device from the cached list before leaving', async () => {
    const page = await mountDetail()
    const cache = page.app.runWithContext(() => useQueryCache())
    cache.setQueryData(['device-management', 'devices'], [{ userId: DEVICE.userId }, { userId: 2 }])
    apiMocks.unbindDevice.mockResolvedValue(undefined)

    const unbindRow = Array.from(page.host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Unbind device'),
    )
    unbindRow?.click()
    await flush()
    const confirm = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'OK',
    )
    confirm?.click()
    await flush()
    await flush()

    expect(apiMocks.unbindDevice).toHaveBeenCalledWith(DEVICE.userId)
    expect(navigation.goBack).toHaveBeenCalledTimes(1)
    expect(cache.getQueryData(['device-management', 'devices'])).toEqual([{ userId: 2 }])
  })
})
