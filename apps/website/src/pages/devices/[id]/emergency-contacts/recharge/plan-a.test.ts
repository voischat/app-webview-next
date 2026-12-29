// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import PlanARecharge from './plan-a.vue'
import type { EmergencyRechargeRecord } from '~/api/emergency-quota'

const apiMocks = vi.hoisted(() => ({
  fetchMockEmergencyQuota: vi.fn(),
  fetchMockEmergencyRechargePackages: vi.fn(),
  fetchMockEmergencyRechargeRecords: vi.fn(),
  submitMockEmergencyRechargeOrder: vi.fn(),
  resetMockEmergencyQuota: vi.fn(),
}))

vi.mock('~/api/emergency-quota', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

const quotaFixture = { remaining: 2, totalPurchased: 75, totalUsed: 73, updatedAt: 0 }

const packagesFixture = [
  { id: 'ecr-10', count: 10, bonusCount: 0, priceFen: 600 },
  { id: 'ecr-50', count: 50, bonusCount: 5, priceFen: 2500, badge: 'value' },
  { id: 'ecr-100', count: 100, bonusCount: 15, priceFen: 4500, badge: 'recommend' },
  { id: 'ecr-200', count: 200, bonusCount: 40, priceFen: 8000 },
]

const recordsFixture = [
  {
    orderNo: 'ECR-MOCK-0002',
    packageId: 'ecr-50',
    count: 55,
    priceFen: 2500,
    channel: 'alipay',
    status: 'paid',
    createdAt: new Date(2026, 11, 24).getTime(),
  },
  {
    orderNo: 'ECR-MOCK-0001',
    packageId: 'ecr-10',
    count: 10,
    priceFen: 600,
    channel: 'wechat',
    status: 'failed',
    createdAt: new Date(2026, 10, 29).getTime(),
  },
]

function successRecordFixture(): EmergencyRechargeRecord {
  return {
    orderNo: 'ECR-MOCK-0004',
    packageId: 'ecr-100',
    count: 115,
    priceFen: 4500,
    channel: 'wechat',
    status: 'paid',
    createdAt: new Date(2026, 11, 29).getTime(),
  }
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  showToast.mockReset()
})

async function mountPlanA() {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue({ ...quotaFixture })
  apiMocks.fetchMockEmergencyRechargePackages.mockResolvedValue(
    packagesFixture.map((item) => ({ ...item })),
  )
  apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue(
    recordsFixture.map((item) => ({ ...item })),
  )
  mounted = await mountPage(PlanARecharge, {
    path: '/devices/:id/emergency-contacts/recharge/plan-a',
    url: '/devices/1/emergency-contacts/recharge/plan-a',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function cardButton(host: HTMLElement, text: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('main button')].find((item) =>
    item.textContent?.includes(text),
  )
  if (!button) throw new Error(`${text} card is missing`)
  return button
}

function hostButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

function modalButton(label: string): HTMLButtonElement {
  const button = [...dialogContent().querySelectorAll<HTMLButtonElement>('footer button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

describe('plan-a package grid', () => {
  it('renders packages with prices, the recommend badge and the quota, and supports selection', async () => {
    const page = await mountPlanA()

    const text = page.host.textContent ?? ''
    expect(text).toContain('当前剩余 2 次')
    expect(text).toContain('100 次')
    expect(text).toContain('送 15 次')
    expect(text).toContain('推荐')
    expect(text).toContain('¥45.00')
    expect(text).toContain('约 ¥0.39/次')
    expect(text).toContain('55 次')
    expect(text).toContain('2026-12-24')
    expect(text).toContain('失败')

    const recommended = cardButton(page.host, '100 次')
    expect(recommended.getAttribute('aria-pressed')).toBe('true')

    const cheapest = cardButton(page.host, '10 次')
    cheapest.click()
    await flush()

    expect(cheapest.getAttribute('aria-pressed')).toBe('true')
    expect(recommended.getAttribute('aria-pressed')).toBe('false')
  })

  it('submits the confirmed order, shows success and refetches the quota', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockResolvedValue(successRecordFixture())
    const page = await mountPlanA()

    hostButton(page.host, '立即充值').click()
    await flush()

    expect(dialogContent().textContent).toContain('100 次')
    expect(dialogContent().textContent).toContain('¥45.00')

    modalButton('立即支付').click()
    await flush()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-100',
      channel: 'wechat',
    })
    expect(apiMocks.fetchMockEmergencyQuota).toHaveBeenCalledTimes(1)

    expect(dialogContent().textContent).toContain('支付成功')
    expect(dialogContent().textContent).toContain('已充值 115 次')

    modalButton('确定').click()
    await flush()
    await flush()

    expect(apiMocks.fetchMockEmergencyQuota).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('shows an error toast and returns to the page when the order is rejected', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockRejectedValue(new TypeError('offline'))
    const page = await mountPlanA()

    hostButton(page.host, '立即充值').click()
    await flush()
    modalButton('立即支付').click()
    await flush()
    await flush()

    expect(showToast).toHaveBeenCalledWith('充值失败，请稍后重试。', { type: 'error' })
    expect(page.host.textContent).toContain('当前剩余 2 次')
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })
})
