// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import DevicesPage from './index.vue'

vi.mock('~/api/device', () => ({
  getConnectedDevices: vi.fn(async () => []),
}))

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
})
