// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { EmergencyRechargePackage, EmergencyRechargeRecord } from '~/api/emergency-quota'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import PlanEPage from './plan-e.vue'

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

const PACKAGES: EmergencyRechargePackage[] = [
  { id: 'ecr-10', count: 10, bonusCount: 0, priceFen: 600 },
  { id: 'ecr-50', count: 50, bonusCount: 5, priceFen: 2500, badge: 'value' },
  { id: 'ecr-100', count: 100, bonusCount: 15, priceFen: 4500, badge: 'recommend' },
  { id: 'ecr-200', count: 200, bonusCount: 40, priceFen: 8000 },
]

function mockRecord(overrides: Partial<EmergencyRechargeRecord> = {}): EmergencyRechargeRecord {
  return {
    orderNo: 'ECR-TEST-1',
    packageId: 'ecr-10',
    count: 10,
    priceFen: 600,
    channel: 'wechat',
    status: 'paid',
    createdAt: Date.now(),
    ...overrides,
  }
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

async function mountPlanE(quota: { remaining: number; totalPurchased: number; totalUsed: number }) {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue({ ...quota, updatedAt: Date.now() })
  apiMocks.fetchMockEmergencyRechargePackages.mockResolvedValue(PACKAGES)
  apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue([
    mockRecord(),
    mockRecord({ orderNo: 'ECR-TEST-2', status: 'failed', createdAt: Date.now() - 86_400_000 }),
  ])
  mounted = await mountPage(PlanEPage, {
    path: '/devices/:id/emergency-contacts/recharge/plan-e',
    url: '/devices/1/emergency-contacts/recharge/plan-e',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function buttonWithLabel(host: HTMLElement, label: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(label),
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

function dialogFooterButton(label: string): HTMLButtonElement {
  const button = [...dialogContent().querySelectorAll<HTMLButtonElement>('footer button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

describe('plan-e care-first recharge', () => {
  it('renders the hero and four care packages with prices, showing the low-remaining note at a low reserve', async () => {
    const page = await mountPlanE({ remaining: 2, totalPurchased: 75, totalUsed: 73 })
    const text = page.host.textContent ?? ''

    expect(text).toContain('为 TA 的安全多一份保障')
    expect(text).toContain('守护余量')
    expect(text).toContain('余量不多，及时补充让守护不中断。')

    expect(text).toContain('安心小包')
    expect(text).toContain('贴心守护')
    expect(text).toContain('守护必备')
    expect(text).toContain('全年无忧')
    expect(text).toContain('¥6.00')
    expect(text).toContain('¥25.00')
    expect(text).toContain('¥45.00')
    expect(text).toContain('¥80.00')
    expect(text).toContain('到账 10 次（含赠送）')
    expect(text).toContain('约 24 个月的安心')
    expect(text).toContain('按每月约 10 次通知估算')

    expect(text).toContain('为亲友充值')
    expect(text).toContain('暂未开放')
    expect(text).toContain('守护记录')
    expect(text).toContain('到账 10 次')
    expect(text).toContain('已生效')
    expect(text).toContain('未完成')
  })

  it('hides the low-remaining note when the reserve is healthy', async () => {
    const page = await mountPlanE({ remaining: 26, totalPurchased: 75, totalUsed: 49 })
    const text = page.host.textContent ?? ''

    expect(text).not.toContain('余量不多，及时补充让守护不中断。')
    expect(text).toContain('守护余量')
  })

  it('records dates as month and day', async () => {
    const created = Date.now()
    apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue([
      mockRecord({ createdAt: created }),
    ])
    const page = await mountPlanE({ remaining: 2, totalPurchased: 75, totalUsed: 73 })
    const date = new Date(created)

    expect(page.host.textContent).toContain(`${date.getMonth() + 1} 月 ${date.getDate()} 日`)
  })

  it('selects a package, confirms, and shows success before the reserve is invalidated', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockResolvedValue(
      mockRecord({ packageId: 'ecr-50', count: 55 }),
    )
    const page = await mountPlanE({ remaining: 2, totalPurchased: 75, totalUsed: 73 })
    const host = page.host

    const packageButton = buttonWithLabel(host, '贴心守护')
    expect(packageButton.getAttribute('aria-pressed')).toBe('false')
    packageButton.click()
    await flush()
    expect(packageButton.getAttribute('aria-pressed')).toBe('true')

    buttonWithLabel(host, '补充守护').click()
    await flush()

    expect(dialogContent().textContent).toContain('确认补充守护')
    expect(dialogContent().textContent).toContain('将立即补充守护余量 · 到账 55 次')

    dialogFooterButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-50',
      channel: 'wechat',
    })

    expect(dialogContent().textContent).toContain('守护已生效')
    expect(dialogContent().textContent).toContain('已到账 55 次，余量已更新。')

    const quotaCalls = apiMocks.fetchMockEmergencyQuota.mock.calls.length
    dialogFooterButton('确定').click()
    await flush()

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(apiMocks.fetchMockEmergencyQuota.mock.calls.length).toBeGreaterThan(quotaCalls)
  })

  it('shows a gentle toast when the order fails and never shows success', async () => {
    apiMocks.submitMockEmergencyRechargeOrder.mockRejectedValue(new TypeError('Failed to fetch'))
    const page = await mountPlanE({ remaining: 2, totalPurchased: 75, totalUsed: 73 })

    buttonWithLabel(page.host, '补充守护').click()
    await flush()

    dialogFooterButton('确认').click()
    await flush()
    await flush()

    expect(showToast).toHaveBeenCalledWith('守护补充没有完成，请稍后再试。', { type: 'error' })
    expect(page.host.textContent).not.toContain('守护已生效')
  })
})
