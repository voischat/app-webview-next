// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import SettingsPage from '~/pages/settings.vue'
import { disposePage, mountPage, type MountedPage } from '~/test/mount-page'

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

describe('settings motion contracts', () => {
  it('presses the entry rows through the shared tinted press with the field tint', async () => {
    mounted = await mountPage(SettingsPage, {
      path: '/settings',
      url: '/settings',
      name: '/settings',
    })

    const rows = [...mounted.host.querySelectorAll('main a')]
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row.classList.contains('press-tint')).toBe(true)
      expect(row.classList.contains('active:bg-surface-field')).toBe(true)
      expect(row.classList.contains('transition-colors')).toBe(false)
      expect(row.classList.contains('active:scale-[0.97]')).toBe(false)
    }
  })
})
