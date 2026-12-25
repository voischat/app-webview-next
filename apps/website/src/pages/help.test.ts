// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import HelpPage from '~/pages/help.vue'
import { disposePage, mountPage, type MountedPage } from '~/test/mount-page'

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

describe('help motion contracts', () => {
  it('presses the help cards through the shared tinted press with the field tint', async () => {
    mounted = await mountPage(HelpPage, { path: '/help', url: '/help' })

    const cards = [...mounted.host.querySelectorAll('main button')]
    expect(cards).toHaveLength(3)
    for (const card of cards) {
      expect(card.classList.contains('press-tint')).toBe(true)
      expect(card.classList.contains('active:bg-surface-field')).toBe(true)
      expect(card.classList.contains('transition-colors')).toBe(false)
      expect(card.classList.contains('active:scale-[0.97]')).toBe(false)
    }
  })
})
