// @vitest-environment jsdom
import type { WechatPayRes } from '@vois/webview-bridge'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import RechargePage from './index.vue'

const apiMocks = vi.hoisted(() => ({
  getEmergencyContacts: vi.fn(),
  createSosRenewOrder: vi.fn(),
  createWechatAppOrder: vi.fn(),
  confirmWechatPayment: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const bridgeMocks = vi.hoisted(() => ({
  requestWechatPay: vi.fn(),
}))

vi.mock('~/bridge/payment-bridge', () => bridgeMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

vi.mock('~/composables/useWechatRenewPayment', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/composables/useWechatRenewPayment')>()
  return {
    ...actual,
    renewPayParams: () => ({ pkgName: 'com.voistech.weila', wxpayAppId: 'wxTest' }),
  }
})

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  bridgeMocks.requestWechatPay.mockReset()
  showToast.mockReset()
})

const contactsFixture = {
  contacts: [],
  quota: { friendMax: 5, phoneMax: 5, sosRemaining: 2 },
}

const sosOrder = {
  orderNo: 'SOS20261229',
  amount: 4500,
  currency: 'CNY',
  productId: 'pkg_sos_100',
  productName: '紧急通知次数 100 次',
  productDesc: '紧急联系人短信通知次数',
}

const paidAnswer: WechatPayRes = { errcode: 0, errmsg: 'ok', data: { wxpaycode: 0 } }

async function mountRecharge() {
  apiMocks.getEmergencyContacts.mockResolvedValue({ ...contactsFixture })
  mounted = await mountPage(RechargePage, {
    path: '/devices/:id/emergency-contacts/recharge',
    url: '/devices/1/emergency-contacts/recharge',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function ctaButton(host: HTMLElement): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('main button')].find((item) =>
    item.textContent?.includes('立即充值'),
  )
  if (!button) throw new Error('cta button is missing')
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
  it('renders the remaining notification count from the emergency contacts quota', async () => {
    const page = await mountRecharge()

    const text = page.host.textContent ?? ''
    expect(text).toContain('剩余通知次数')
    expect(text).toContain('2')
    expect(text).toContain('立即充值')
    expect(apiMocks.getEmergencyContacts).toHaveBeenCalledWith(1)
  })

  it('creates the sos order, pays through the bridge and refreshes the quota', async () => {
    apiMocks.createSosRenewOrder.mockResolvedValue(sosOrder)
    apiMocks.createWechatAppOrder.mockResolvedValue({
      orderNo: sosOrder.orderNo,
      tradeNo: 'WX20261229',
      prepay: {},
    })
    bridgeMocks.requestWechatPay.mockResolvedValue(paidAnswer)
    const page = await mountRecharge()

    ctaButton(page.host).click()
    await flush()
    await flush()

    expect(apiMocks.createSosRenewOrder).toHaveBeenCalledWith({
      userId: 1,
      payMethod: 'wechat',
      pkgName: 'com.voistech.weila',
    })
    expect(dialogContent().textContent).toContain('紧急通知次数 100 次')
    expect(dialogContent().textContent).toContain('¥45.00')

    modalButton('支付').click()
    await flush()
    await flush()

    expect(apiMocks.createWechatAppOrder).toHaveBeenCalledWith({
      appId: 'wxTest',
      orderNo: sosOrder.orderNo,
      productId: sosOrder.productId,
    })
    expect(bridgeMocks.requestWechatPay).toHaveBeenCalled()
    expect(apiMocks.confirmWechatPayment).toHaveBeenCalledWith({
      orderNo: sosOrder.orderNo,
      tradeNo: 'WX20261229',
    })
    expect(dialogContent().textContent).toContain('支付成功')

    modalButton('确定').click()
    await flush()

    expect(apiMocks.getEmergencyContacts).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('keeps the modal dismissible while the bridge is paying', async () => {
    apiMocks.createSosRenewOrder.mockResolvedValue(sosOrder)
    apiMocks.createWechatAppOrder.mockResolvedValue({
      orderNo: sosOrder.orderNo,
      tradeNo: 'WX20261229',
      prepay: {},
    })
    bridgeMocks.requestWechatPay.mockReturnValue(new Promise<WechatPayRes>(() => {}))
    const page = await mountRecharge()

    ctaButton(page.host).click()
    await flush()
    await flush()
    modalButton('支付').click()
    await flush()

    expect(dialogContent().textContent).toContain('支付中')
    modalButton('关闭').click()
    await flush()

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })
})
