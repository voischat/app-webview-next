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
})

describe('devices list page', () => {
  it('offers the pairing-code entry above the connected devices', async () => {
    mounted = await mountPage(DevicesPage, {
      path: '/devices',
      url: '/devices',
      name: '/devices',
    })
    await flush()
    await flush()

    const headings = Array.from(mounted.host.querySelectorAll('main h2')).map(
      (heading) => heading.textContent,
    )
    expect(headings).toEqual(['Add device', 'Connected devices'])

    const link = mounted.host.querySelector<HTMLAnchorElement>('a[href="/devices/bind"]')
    expect(link?.textContent).toContain('Enter pairing code')
    expect(mounted.host.querySelector('main')?.textContent).toContain('No connected devices.')
  })
})
