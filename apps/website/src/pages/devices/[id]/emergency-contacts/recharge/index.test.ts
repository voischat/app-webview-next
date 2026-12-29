// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import RechargePage from './index.vue'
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
    count: 50,
    bonusCount: 5,
    priceFen: 2500,
    channel: 'alipay',
    status: 'paid',
    createdAt: new Date(2026, 11, 24).getTime(),
  },
  {
    orderNo: 'ECR-MOCK-0001',
    packageId: 'ecr-10',
    count: 10,
    bonusCount: 0,
    priceFen: 600,
    channel: 'wechat',
    status: 'failed',
    createdAt: new Date(2026, 10, 29).getTime(),
  },
]

function successRecordFixture(packageId: string): EmergencyRechargeRecord {
  const pkg = packagesFixture.find((item) => item.id === packageId)
  if (!pkg) throw new Error(`fixture package ${packageId} is missing`)
  return {
    orderNo: 'ECR-MOCK-0004',
    packageId: pkg.id,
    count: pkg.count,
    bonusCount: pkg.bonusCount,
    priceFen: pkg.priceFen,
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

async function mountRecharge() {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue({ ...quotaFixture })
  apiMocks.fetchMockEmergencyRechargePackages.mockResolvedValue(
    packagesFixture.map((item) => ({ ...item })),
  )
  apiMocks.fetchMockEmergencyRechargeRecords.mockResolvedValue(
    recordsFixture.map((item) => ({ ...item })),
  )
  apiMocks.submitMockEmergencyRechargeOrder.mockResolvedValue(successRecordFixture('ecr-200'))
  mounted = await mountPage(RechargePage, {
    path: '/devices/:id/emergency-contacts/recharge',
    url: '/devices/1/emergency-contacts/recharge',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function channelRow(host: HTMLElement, label: string): HTMLButtonElement {
  const row = [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((item) =>
    item.textContent?.includes(label),
  )
  if (!row) throw new Error(`channel row ${label} is missing`)
  return row
}

function cardButton(host: HTMLElement, text: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('main button')].find((item) =>
    item.textContent?.includes(text),
  )
  if (!button) throw new Error(`${text} card is missing`)
  return button
}

function ctaButton(host: HTMLElement): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('main button')].find((item) =>
    item.textContent?.includes('立即充值'),
  )
  if (!button) throw new Error('cta button is missing')
  return button
}

function expanderToggle(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('button[aria-expanded]')
  if (!button) throw new Error('expander toggle is missing')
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

describe('emergency recharge page', () => {
  it('renders the quota meter, three collapsed packages, both channel rows and records', async () => {
    const page = await mountRecharge()

    const text = page.host.textContent ?? ''
    expect(text).toContain('剩余通知次数')
    expect(text).toContain('73')
    expect(text).toContain('75')
    expect(text).toContain('10 次')
    expect(text).toContain('50 次')
    expect(text).toContain('100 次')
    expect(text).not.toContain('200 次')
    expect(expanderToggle(page.host).getAttribute('aria-expanded')).toBe('false')
    expect(text).toContain('更多套餐')

    const wechatRow = channelRow(page.host, '微信支付')
    const alipayRow = channelRow(page.host, '支付宝')
    expect(wechatRow.getAttribute('aria-checked')).toBe('true')
    expect(alipayRow.getAttribute('aria-checked')).toBe('false')
    expect(ctaButton(page.host).textContent).toContain('¥45.00')
    expect(ctaButton(page.host).disabled).toBe(false)

    expect(text).toContain('50 次')
    expect(text).toContain('送 5 次')
    expect(text).toContain('支付宝')
    expect(text).toContain('已充值')
    expect(text).toContain('失败')
    expect(text).toContain('2026-12-24')

    expanderToggle(page.host).click()
    await flush()
    expect(expanderToggle(page.host).getAttribute('aria-expanded')).toBe('true')
    expect(page.host.textContent).toContain('200 次')

    cardButton(page.host, '200 次').click()
    await flush()
    expect(ctaButton(page.host).textContent).toContain('¥80.00')
  })

  it('pays the expanded fourth package through the expander and shows the success modal', async () => {
    const page = await mountRecharge()

    expanderToggle(page.host).click()
    await flush()

    const expanded = cardButton(page.host, '200 次')
    expanded.click()
    await flush()
    expect(expanded.getAttribute('aria-pressed')).toBe('true')

    ctaButton(page.host).click()
    await flush()

    expect(dialogContent().textContent).toContain('200 次')
    expect(dialogContent().textContent).toContain('¥80.00')
    expect(dialogContent().textContent).toContain('支付方式 · 微信支付')

    modalButton('立即支付').click()
    await flush()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-200',
      channel: 'wechat',
    })
    expect(dialogContent().textContent).toContain('支付成功')
    expect(dialogContent().textContent).toContain('已充值 200 次')
    expect(dialogContent().textContent).toContain('送 40 次')

    modalButton('确定').click()
    await flush()
    await flush()

    expect(apiMocks.fetchMockEmergencyQuota).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('switching the channel to alipay is passed to the submit call', async () => {
    const page = await mountRecharge()

    channelRow(page.host, '支付宝').click()
    await flush()
    expect(channelRow(page.host, '支付宝').getAttribute('aria-checked')).toBe('true')
    expect(channelRow(page.host, '微信支付').getAttribute('aria-checked')).toBe('false')

    expanderToggle(page.host).click()
    await flush()
    cardButton(page.host, '200 次').click()
    await flush()

    ctaButton(page.host).click()
    await flush()
    expect(dialogContent().textContent).toContain('支付方式 · 支付宝')

    modalButton('立即支付').click()
    await flush()
    await flush()

    expect(apiMocks.submitMockEmergencyRechargeOrder).toHaveBeenCalledWith({
      deviceId: 1,
      packageId: 'ecr-200',
      channel: 'alipay',
    })
  })
})
