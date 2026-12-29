// @vitest-environment jsdom
import { defineComponent, h } from 'vue'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import type { EmergencyNotificationQuota } from '~/api/emergency-quota'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import QuotaMeter from './quota-meter.vue'

const LOW_QUOTA: EmergencyNotificationQuota = {
  remaining: 2,
  totalPurchased: 75,
  totalUsed: 73,
  updatedAt: 0,
}

const HEALTHY_QUOTA: EmergencyNotificationQuota = {
  remaining: 60,
  totalPurchased: 75,
  totalUsed: 15,
  updatedAt: 0,
}

const TINY_FRACTION_QUOTA: EmergencyNotificationQuota = {
  remaining: 1,
  totalPurchased: 200,
  totalUsed: 199,
  updatedAt: 0,
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

async function mountMeter(quota: EmergencyNotificationQuota): Promise<MountedPage> {
  const host = defineComponent({ render: () => h(QuotaMeter, { quota }) })
  mounted = await mountPage(host, { path: '/', url: '/', locale: 'zh-CN' })
  await flush()
  await flush()
  return mounted
}

function progressArc(page: MountedPage): SVGElement {
  const arc = page.host.querySelector<SVGElement>('circle[data-arc="progress"]')
  if (!arc) throw new Error('progress arc is missing')
  return arc
}

function meterState(page: MountedPage): string | null {
  return page.host.querySelector('[data-state]')?.getAttribute('data-state') ?? null
}

describe('quota-meter', () => {
  it('renders the seeded quota numbers and captions', async () => {
    const page = await mountMeter(LOW_QUOTA)

    const values = [...page.host.querySelectorAll('p.tabular-nums')].map((item) =>
      item.textContent?.trim(),
    )
    expect(values).toEqual(['2', '73', '75'])

    const captions = [...page.host.querySelectorAll('p.text-text-secondary')].map((item) =>
      item.textContent?.trim(),
    )
    expect(captions).toContain('剩余通知次数')
    expect(captions).toContain('已使用')
    expect(captions).toContain('累计充值')
  })

  it('marks a low fraction with the danger arc state', async () => {
    const page = await mountMeter(LOW_QUOTA)

    expect(meterState(page)).toBe('low')
    expect(progressArc(page).classList.contains('text-danger')).toBe(true)
    expect(progressArc(page).classList.contains('text-primary')).toBe(false)
  })

  it('marks a healthy fraction with the primary arc state', async () => {
    const page = await mountMeter(HEALTHY_QUOTA)

    expect(meterState(page)).toBe('ok')
    expect(progressArc(page).classList.contains('text-primary')).toBe(true)
    expect(progressArc(page).classList.contains('text-danger')).toBe(false)
  })

  it('keeps a tiny fraction above the minimum visible arc', async () => {
    const page = await mountMeter(TINY_FRACTION_QUOTA)

    const offset = Number(progressArc(page).getAttribute('stroke-dashoffset'))
    const circumference = Math.PI * 2 * 64
    expect(offset).toBeCloseTo(circumference * (1 - 4 / 360), 4)
  })
})
