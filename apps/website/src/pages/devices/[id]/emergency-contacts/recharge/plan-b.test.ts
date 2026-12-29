// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { EmergencyRechargeRecord } from '~/api/emergency-quota'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import PlanBPage from './plan-b.vue'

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

const DAY_MS = 24 * 60 * 60 * 1000

const MOCK_PACKAGES = [
  { id: 'ecr-10', count: 10, bonusCount: 0, priceFen: 600 },
  { id: 'ecr-50', count: 50, bonusCount: 5, priceFen: 2500, badge: 'value' },
  { id: 'ecr-100', count: 100, bonusCount: 15, priceFen: 4500, badge: 'recommend' },
  { id: 'ecr-200', count: 200, bonusCount: 40, priceFen: 8000 },
]

const MOCK_RECORDS = [
  {
    orderNo: 'ECR-MOCK-0002',
    packageId: 'ecr-50',
    count: 55,
    priceFen: 2500,
    channel: 'alipay',
    status: 'paid',
    createdAt: Date.now() - 12 * DAY_MS,
  },
  {
    orderNo: 'ECR-MOCK-0001',
    packageId: 'ecr-10',
    count: 10,
    priceFen: 600,
    channel: 'wechat',
    status: 'failed',
    createdAt: Date.now() - 30 * DAY_MS,
  },
]

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  apiMocks.fetchMockEmergencyQuota.mockReset()
  apiMocks.fetchMockEmergencyRechargePackages.mockReset()
  apiMocks.fetchMockEmergencyRechargeRecords.mockReset()
  apiMocks.submitMockEmergencyRechargeOrder.mockReset()
  showToast.mockReset()
})

async function mountPlanB() {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue({
    remaining: 2,
    totalPurchased: 75,
    totalUsed: 73,
    updatedAt: Date.now(),
  })
  apiMocks.fetchMockEmergencyRechargePackages.mockResolvedValue(MOCK_PACKAGES)
  apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue(MOCK_RECORDS)
  mounted = await mountPage(PlanBPage, {
    path: '/devices/:id/emergency-contacts/recharge/plan-b',
    url: '/devices/1/emergency-contacts/recharge/plan-b',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function stepperButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

function ctaButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('main button')].find(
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

describe('emergency recharge plan-b', () => {
  it('renders the seeded quota in the meter and steps through tiers with transparent pricing', async () => {
    const page = await mountPlanB()

    const text = page.host.textContent ?? ''
    expect(text).toContain('剩余通知次数')
    expect(text).toContain('已使用')
    expect(text).toContain('累计充值')
    expect(text).toContain('73')
    expect(text).toContain('75')
    expect(page.host.querySelector('circle')).not.toBeNull()
    expect(/\d{4}-\d{2}-\d{2}/.test(text)).toBe(true)
    expect(text).toContain('支付失败')
    expect(page.host.querySelector('.bg-danger')).not.toBeNull()

    expect(text).toContain('充值 100 次')
    expect(text).toContain('送 15 次')
    expect(text).toContain('¥45.00')
    expect(text).toContain('约 ¥0.39/次')
    expect(text).toContain('推荐')

    const decrease = stepperButton(page.host, '上一档')
    decrease.click()
    await flush()

    const tierText = page.host.textContent ?? ''
    expect(tierText).toContain('充值 50 次')
    expect(tierText).toContain('¥25.00')
    expect(tierText).toContain('约 ¥0.45/次')
    expect(tierText).toContain('比上一档多 45 次，¥19.00')
    expect(tierText).not.toContain('推荐')

    decrease.click()
    await flush()

    const firstTierText = page.host.textContent ?? ''
    expect(firstTierText).toContain('充值 10 次')
    expect(firstTierText).toContain('¥6.00')
    expect(firstTierText).toContain('约 ¥0.60/次')
    expect(firstTierText).not.toContain('送')
    expect(stepperButton(page.host, '上一档').disabled).toBe(true)

    stepperButton(page.host, '下一档').click()
    await flush()
    expect(page.host.textContent ?? '').toContain('充值 50 次')
    expect(stepperButton(page.host, '上一档').disabled).toBe(false)
  })

  it('confirms the order, shows success, and refreshes the meter after closing', async () => {
    const record: EmergencyRechargeRecord = {
      orderNo: 'ECR-TEST',
      packageId: 'ecr-100',
      count: 115,
      priceFen: 4500,
      channel: 'wechat',
      status: 'paid',
      createdAt: Date.now(),
    }
    apiMocks.submitMockEmergencyRechargeOrder.mockResolvedValue(record)
    const page = await mountPlanB()

    ctaButton(page.host, '立即充值 ¥45.00').click()
    await flush()

    expect(dialogContent().textContent ?? '').toContain('确认充值')
    expect(dialogContent().textContent ?? '').toContain('支付方式：微信支付')
    expect(apiMocks.submitMockEmergencyRechargeOrder).not.toHaveBeenCalled()

    modalButton('立即充值 ¥45.00').click()
    await flush()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-100',
      channel: 'wechat',
    })
    const successText = dialogContent().textContent ?? ''
    expect(successText).toContain('充值成功')
    expect(successText).toContain('充值 115 次')
    expect(successText).toContain('当前剩余 117 次')

    const quotaCallsBefore = apiMocks.fetchMockEmergencyQuota.mock.calls.length

    modalButton('确定').click()
    await flush()

    expect(apiMocks.fetchMockEmergencyQuota.mock.calls.length).toBeGreaterThan(quotaCallsBefore)
    expect(page.host.textContent ?? '').not.toContain('充值成功')
  })

  it('toasts the fallback error when the order submission is rejected', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockRejectedValue(new TypeError('Failed to fetch'))
    const page = await mountPlanB()

    ctaButton(page.host, '立即充值 ¥45.00').click()
    await flush()
    modalButton('立即充值 ¥45.00').click()
    await flush()
    await flush()

    expect(showToast).toHaveBeenCalledWith('支付失败，请稍后重试', { type: 'error' })
    expect(page.host.textContent ?? '').not.toContain('充值成功')
  })
})
