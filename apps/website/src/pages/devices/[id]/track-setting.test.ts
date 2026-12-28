// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import TrackSettingPage from './track-setting.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
  getDeviceFenceAlertMode: vi.fn(),
  setDeviceFenceAlertMode: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
})

describe('track-setting page', () => {
  it('renders the settings panel for the routed device', async () => {
    apiMocks.getDeviceTrackMode.mockResolvedValue('off')
    mounted = await mountPage(TrackSettingPage, {
      path: '/devices/:id/track-setting',
      url: '/devices/1848581/track-setting',
    })
    await flush()
    await flush()

    expect(mounted.host.querySelector('h1.page-title')?.textContent?.trim()).toBe(
      'Track reporting settings',
    )
    const rows = [...mounted.host.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(rows).toHaveLength(4)
    expect(
      rows.find((row) => row.getAttribute('aria-checked') === 'true')?.textContent?.trim(),
    ).toBe('Off')
    expect(apiMocks.getDeviceTrackMode).toHaveBeenCalledWith(1848581)
  })
})
