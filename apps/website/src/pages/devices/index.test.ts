// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { getConnectedDevices, type Device } from '~/api/device'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import DevicesPage from './index.vue'

vi.mock('~/api/device', () => ({
  getConnectedDevices: vi.fn(async () => []),
}))

function device(userId: number, nick: string): Device {
  return {
    userId,
    userNum: String(userId),
    nick,
    avatar: '',
    product: 'VOIS',
    imei: '860000000000000',
    version: '1.0.0',
    sdkVersion: '1.0.0',
    activatedAt: '2026-01-01 00:00:00',
    online: true,
    battery: 80,
    shareLocation: true,
    locationSupport: true,
    reminderSupport: true,
    emergencySupport: true,
    simCard: null,
  }
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  vi.unstubAllEnvs()
})

async function mountDevicesPage(): Promise<MountedPage> {
  mounted = await mountPage(DevicesPage, {
    path: '/devices',
    url: '/devices',
    name: '/devices',
  })
  await flush()
  await flush()
  return mounted
}

function headings(host: HTMLElement): (string | null)[] {
  return Array.from(host.querySelectorAll('main h2')).map((heading) => heading.textContent)
}

describe('devices list page', () => {
  it('offers the pairing-code entry above the connected devices on the dev server', async () => {
    vi.stubEnv('DEV', true)
    const { host } = await mountDevicesPage()

    expect(headings(host)).toEqual(['Add device', 'Connected devices'])

    const link = host.querySelector<HTMLAnchorElement>('a[href="/devices/bind"]')
    expect(link?.textContent).toContain('Enter pairing code')
    expect(host.querySelector('main')?.textContent).toContain('No connected devices.')
  })

  it('hides the pairing-code entry outside the dev server', async () => {
    vi.stubEnv('DEV', false)
    const { host } = await mountDevicesPage()

    expect(headings(host)).toEqual(['Connected devices'])
    expect(host.querySelector('a[href="/devices/bind"]')).toBeNull()
    expect(host.querySelector('main')?.textContent).not.toContain('Add device')
    expect(host.querySelector('main')?.textContent).toContain('No connected devices.')
  })

  it('gives the header recharge action press feedback and keeps the bind row tint-only', async () => {
    vi.stubEnv('DEV', true)
    const { host } = await mountDevicesPage()

    const action = [...host.querySelectorAll<HTMLButtonElement>('header button')].find((button) =>
      button.textContent?.includes('Devices to recharge'),
    )
    expect(action?.classList.contains('press')).toBe(true)

    const bindLink = host.querySelector<HTMLAnchorElement>('a[href="/devices/bind"]')
    expect(bindLink?.classList.contains('nav-item')).toBe(true)
    expect(bindLink?.classList.contains('press')).toBe(false)
  })

  it('reveals the connected devices from the top when they load', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(getConnectedDevices).mockResolvedValueOnce([device(1, 'Alice'), device(2, 'Bob')])

    const { host } = await mountDevicesPage()

    const list = host.querySelector('main ul')
    expect(list?.classList.contains('list-reveal')).toBe(true)
    const items = Array.from(host.querySelectorAll<HTMLElement>('main ul > li'))
    expect(items).toHaveLength(2)
    expect(items[0]?.textContent).toContain('Alice')
    expect(items[0]?.style.getPropertyValue('--reveal-delay')).toBe('0ms')
    expect(items[1]?.style.getPropertyValue('--reveal-delay')).toBe('24ms')
  })

  it('announces the loading skeleton to screen readers while devices are pending', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(getConnectedDevices).mockImplementationOnce(() => new Promise(() => {}))

    const { host } = await mountDevicesPage()

    const status = host.querySelector('[role="status"]')
    expect(status).not.toBeNull()
    expect(status?.querySelector('.sr-only')?.textContent).toBe('Loading…')
    expect(status?.querySelector('ul')?.getAttribute('aria-hidden')).toBe('true')
  })
})
