// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { h } from 'vue'
import PageHeader from './PageHeader.vue'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'

const DEBUG_SCRIPT_SELECTOR = 'script[src="/__debug/client.js"]'

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  document.querySelector(DEBUG_SCRIPT_SELECTOR)?.remove()
})

async function mountHeader(): Promise<MountedPage> {
  mounted = await mountPage(
    { render: () => h(PageHeader, { title: 'Devices' }) },
    { path: '/x', url: '/x' },
  )
  await flush()
  return mounted
}

describe('PageHeader', () => {
  it('gives the back button press feedback', async () => {
    const page = await mountHeader()

    const back = page.host.querySelector<HTMLButtonElement>('header button')
    expect(back).not.toBeNull()
    expect(back?.classList.contains('press')).toBe(true)
  })

  it('gives the debug title button press feedback', async () => {
    const debugScript = document.createElement('script')
    debugScript.setAttribute('src', '/__debug/client.js')
    document.head.append(debugScript)

    const page = await mountHeader()

    const title = page.host.querySelector<HTMLButtonElement>('header button.page-title')
    expect(title).not.toBeNull()
    expect(title?.classList.contains('press')).toBe(true)
    expect(title?.getAttribute('aria-haspopup')).toBe('dialog')
  })
})
