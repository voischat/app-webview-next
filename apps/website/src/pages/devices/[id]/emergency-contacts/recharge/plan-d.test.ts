// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { EmergencyRechargeRecord } from '~/api/emergency-quota'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import PlanDPage from './plan-d.vue'

const apiMocks = vi.hoisted(() => ({
  fetchMockEmergencyQuota: vi.fn(),
  fetchMockEmergencyRechargePackages: vi.fn(),
  fetchMockEmergencyRechargeRecords: vi.fn(),
  submitMockEmergencyRechargeOrder: vi.fn(),
}))

vi.mock('~/api/emergency-quota', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

const PACKAGES = [
  { id: 'ecr-10', count: 10, bonusCount: 0, priceFen: 600 },
  { id: 'ecr-50', count: 50, bonusCount: 5, priceFen: 2500, badge: 'value' },
  { id: 'ecr-100', count: 100, bonusCount: 15, priceFen: 4500, badge: 'recommend' },
  { id: 'ecr-200', count: 200, bonusCount: 40, priceFen: 8000 },
]

const QUOTA = { remaining: 2, totalPurchased: 75, totalUsed: 73, updatedAt: 1766000000000 }

const RECORDS = [
  {
    orderNo: 'ECR-MOCK-0003',
    packageId: 'ecr-10',
    count: 10,
    priceFen: 600,
    channel: 'wechat',
    status: 'paid',
    createdAt: 1766000000000,
  },
  {
    orderNo: 'ECR-MOCK-0002',
    packageId: 'ecr-50',
    count: 55,
    priceFen: 2500,
    channel: 'alipay',
    status: 'paid',
    createdAt: 1765000000000,
  },
  {
    orderNo: 'ECR-MOCK-0001',
    packageId: 'ecr-10',
    count: 10,
    priceFen: 600,
    channel: 'wechat',
    status: 'failed',
    createdAt: 1763000000000,
  },
]

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  showToast.mockReset()
})

async function mountPlanD(): Promise<MountedPage> {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue({ ...QUOTA })
  apiMocks.fetchMockEmergencyRechargePackages.mockResolvedValue(PACKAGES.map((pkg) => ({ ...pkg })))
  apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue(
    RECORDS.map((record) => ({ ...record })),
  )
  const page = await mountPage(PlanDPage, {
    path: '/devices/:id/emergency-contacts/recharge/plan-d',
    url: '/devices/1/emergency-contacts/recharge/plan-d',
    locale: 'zh-CN',
  })
  mounted = page
  await flush()
  return page
}

function findButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(label),
  )
  if (!button) throw new Error(`button ${label} is missing`)
  return button
}

function paidRecord(channel: 'wechat' | 'alipay'): EmergencyRechargeRecord {
  return {
    orderNo: 'ECR-TEST-1',
    packageId: 'ecr-100',
    count: 115,
    priceFen: 4500,
    channel,
    status: 'paid',
    createdAt: Date.now(),
  }
}

describe('plan-d quick checkout', () => {
  it('renders quick tiers with derived amounts and reveals every package behind 更多套餐', async () => {
    const page = await mountPlanD()
    const text = () => page.host.textContent ?? ''

    expect(text()).toContain('剩余 2 次')
    expect(text()).toContain('¥6.00 · 10 次')
    expect(text()).toContain('¥45.00 · 115 次')
    expect(text()).toContain('推荐')
    expect(text()).not.toContain('¥25.00')

    const payButton = findButton(page.host, '立即支付')
    expect(payButton.textContent).toContain('¥45.00')

    findButton(page.host, '更多套餐').click()
    await flush()
    expect(text()).toContain('55 次')
    expect(text()).toContain('¥25.00')

    findButton(page.host, '¥25.00').click()
    await flush()
    expect(findButton(page.host, '立即支付').textContent).toContain('¥25.00')

    findButton(page.host, '¥6.00').click()
    await flush()
    expect(findButton(page.host, '立即支付').textContent).toContain('¥6.00')
  })

  it('pays straight from the CTA with the selected package and channel, then shows the credited banner', async () => {
    const page = await mountPlanD()

    let releasePayment: (record: EmergencyRechargeRecord) => void = () => {
      throw new Error('payment promise was not captured')
    }
    apiMocks.submitMockEmergencyRechargeOrder.mockImplementation(
      () =>
        new Promise<EmergencyRechargeRecord>((resolve) => {
          releasePayment = resolve
        }),
    )

    const alipayRow = findButton(page.host, '支付宝')
    expect(alipayRow.getAttribute('aria-checked')).toBe('false')
    alipayRow.click()
    await flush()
    expect(alipayRow.getAttribute('aria-checked')).toBe('true')

    findButton(page.host, '立即支付').click()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-100',
      channel: 'alipay',
    })
    expect(page.host.textContent).toContain('支付中')
    expect(page.host.textContent).toContain('¥45.00')
    expect(findButton(page.host, '立即支付').disabled).toBe(true)

    releasePayment(paidRecord('alipay'))
    await flush()
    await flush()

    expect(page.host.textContent).toContain('充值成功 · 到账 115 次')
    expect(apiMocks.fetchMockEmergencyQuota.mock.calls.length).toBeGreaterThan(1)
    expect(apiMocks.fetchMockEmergencyRechargeRecords.mock.calls.length).toBeGreaterThan(1)

    findButton(page.host, '完成').click()
    await flush()
    expect(findButton(page.host, '立即支付')).toBeTruthy()
  })

  it('toasts a retryable failure and re-enables the CTA', async () => {
    const page = await mountPlanD()
    apiMocks.submitMockEmergencyRechargeOrder.mockRejectedValue(new Error('declined'))

    findButton(page.host, '立即支付').click()
    await flush()
    await flush()

    expect(showToast).toHaveBeenCalledWith('支付未完成，请重试。', { type: 'error' })
    expect(findButton(page.host, '立即支付').disabled).toBe(false)
    expect(page.host.textContent).not.toContain('充值成功')
  })
})
