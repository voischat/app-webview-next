// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import PlanCPage from './plan-c.vue'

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

function seedQuota(remaining: number) {
  return { remaining, totalPurchased: 75, totalUsed: 73, updatedAt: Date.now() }
}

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

async function mountPlanC() {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue(seedQuota(2))
  apiMocks.fetchMockEmergencyRechargePackages.mockResolvedValue(PACKAGES)
  mounted = await mountPage(PlanCPage, {
    path: '/devices/:id/emergency-contacts/recharge/plan-c',
    url: '/devices/1/emergency-contacts/recharge/plan-c',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function planButton(host: HTMLElement, name: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(name),
  )
  if (!button) throw new Error(`${name} button is missing`)
  return button
}

function ctaButton(host: HTMLElement): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === '立即订阅',
  )
  if (!button) throw new Error('subscribe button is missing')
  return button
}

function dialogContent(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
}

function modalButton(label: string): HTMLButtonElement {
  const content = dialogContent()
  if (!content) throw new Error('dialog content is missing')
  const button = [...content.querySelectorAll<HTMLButtonElement>('footer button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

describe('plan-c care subscription', () => {
  it('renders the three mapped plans with grants and prices and switches selection', async () => {
    const page = await mountPlanC()
    const text = page.host.textContent ?? ''

    expect(text).toContain('月度守护')
    expect(text).toContain('年度守护')
    expect(text).toContain('单次加充')
    expect(text).toContain('55 次到账')
    expect(text).toContain('240 次到账')
    expect(text).toContain('115 次到账')
    expect(text).toContain('¥25.00')
    expect(text).toContain('¥80.00')
    expect(text).toContain('¥45.00')
    expect(text).toContain('约 ¥0.45/次')
    expect(text).toContain('约 ¥0.33/次')
    expect(text).toContain('年省 ¥29.09')

    expect(planButton(page.host, '年度守护').getAttribute('aria-pressed')).toBe('true')
    expect(planButton(page.host, '月度守护').getAttribute('aria-pressed')).toBe('false')

    planButton(page.host, '月度守护').click()
    await flush()

    expect(planButton(page.host, '月度守护').getAttribute('aria-pressed')).toBe('true')
    expect(planButton(page.host, '年度守护').getAttribute('aria-pressed')).toBe('false')
  })

  it('orders the mapped package on confirm and refreshes the quota after success', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockResolvedValue({
      orderNo: 'ECRTEST-0001',
      packageId: 'ecr-200',
      count: 240,
      priceFen: 8000,
      channel: 'wechat',
      status: 'paid',
      createdAt: Date.now(),
    })
    apiMocks.fetchMockEmergencyQuota
      .mockResolvedValueOnce(seedQuota(2))
      .mockResolvedValue(seedQuota(242))

    const page = await mountPlanC()
    apiMocks.fetchMockEmergencyQuota.mockResolvedValue(seedQuota(242))

    ctaButton(page.host).click()
    await flush()

    const confirmContent = dialogContent()
    expect(confirmContent?.textContent).toContain('确认订阅')
    expect(confirmContent?.textContent).toContain('240 次到账')
    expect(confirmContent?.textContent).toContain('¥80.00')
    expect(confirmContent?.textContent).toContain('不会自动续订')

    modalButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-200',
      channel: 'wechat',
    })
    expect(dialogContent()?.textContent).toContain('订阅成功')
    expect(dialogContent()?.textContent).toContain('已到账 240 次')

    modalButton('确定').click()
    await flush()
    await flush()
    await flush()

    expect(dialogContent()).toBeNull()
    expect(apiMocks.fetchMockEmergencyQuota).toHaveBeenCalledTimes(2)
    expect(page.host.textContent).toContain('242')
  })

  it('shows an error toast and re-enables the page when the order fails', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockRejectedValue(new TypeError('Failed to fetch'))
    const page = await mountPlanC()

    ctaButton(page.host).click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(showToast).toHaveBeenCalledWith('无法连接服务器，请检查网络后重试。', { type: 'error' })
    expect(dialogContent()).toBeNull()
    expect(ctaButton(page.host).disabled).toBe(false)
  })

  it('loads recharge records with status tags when the section opens', async () => {
    apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue([
      {
        orderNo: 'ECR-MOCK-0003',
        packageId: 'ecr-200',
        count: 240,
        priceFen: 8000,
        channel: 'wechat',
        status: 'paid',
        createdAt: Date.now(),
      },
      {
        orderNo: 'ECR-MOCK-0001',
        packageId: 'ecr-10',
        count: 10,
        priceFen: 600,
        channel: 'wechat',
        status: 'failed',
        createdAt: Date.now(),
      },
    ])
    const page = await mountPlanC()

    expect(page.host.textContent).not.toContain('已充值')

    planButton(page.host, '查看充值记录').click()
    await flush()
    await flush()

    expect(apiMocks.fetchMockEmergencyRechargeRecords).toHaveBeenCalledWith(1)
    const text = page.host.textContent ?? ''
    expect(text).toContain('充值记录')
    expect(text).toContain('已充值')
    expect(text).toContain('失败')
    expect(text).toContain('年度守护')
    expect(text).toContain('其他充值 · 10 次')
  })
})
