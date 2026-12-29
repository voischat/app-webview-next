// @vitest-environment jsdom
import { defineComponent, h } from 'vue'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import QuotaMeter from './quota-meter.vue'

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

async function mountMeter(remaining: number): Promise<MountedPage> {
  const host = defineComponent({ render: () => h(QuotaMeter, { remaining }) })
  mounted = await mountPage(host, { path: '/', url: '/', locale: 'zh-CN' })
  await flush()
  return mounted
}

describe('quota-meter', () => {
  it('renders the remaining count and its caption inside the ring', async () => {
    const page = await mountMeter(2)

    const values = [...page.host.querySelectorAll('p.tabular-nums')].map((item) =>
      item.textContent?.trim(),
    )
    expect(values).toEqual(['2'])

    const captions = [...page.host.querySelectorAll('p.text-text-secondary')].map((item) =>
      item.textContent?.trim(),
    )
    expect(captions).toEqual(['剩余通知次数'])

    const ring = page.host.querySelector('circle')
    expect(ring).not.toBeNull()
  })

  it('renders a different remaining count as given', async () => {
    const page = await mountMeter(117)

    const value = page.host.querySelector('p.tabular-nums')
    expect(value?.textContent?.trim()).toBe('117')
  })
})
