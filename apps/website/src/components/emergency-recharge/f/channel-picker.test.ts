// @vitest-environment jsdom
import { h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { EmergencyRechargeChannel } from '~/api/emergency-quota'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import ChannelPicker from './channel-picker.vue'

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

function mountPicker(
  modelValue: EmergencyRechargeChannel,
  onUpdate: (value: EmergencyRechargeChannel) => void,
) {
  return mountPage(
    {
      render: () => h(ChannelPicker, { modelValue, 'onUpdate:modelValue': onUpdate }),
    },
    {
      path: '/emergency-recharge/channel-picker',
      url: '/emergency-recharge/channel-picker',
      locale: 'zh-CN',
    },
  )
}

function radioRows(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
}

function rowWith(host: HTMLElement, text: string): HTMLButtonElement {
  const row = radioRows(host).find((item) => item.textContent?.includes(text))
  if (!row) throw new Error(`channel row ${text} is missing`)
  return row
}

describe('channel-picker', () => {
  it('renders both channel rows with the wechat icon row checked by default', async () => {
    const onUpdate = vi.fn()
    mounted = await mountPicker('wechat', onUpdate)
    await flush()

    expect(radioRows(mounted.host)).toHaveLength(2)
    expect(mounted.host.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe(
      '支付方式',
    )

    const wechatRow = rowWith(mounted.host, '微信支付')
    expect(wechatRow.querySelector('.i-ph-wechat-logo')).toBeTruthy()
    expect(wechatRow.getAttribute('aria-checked')).toBe('true')

    const alipayRow = rowWith(mounted.host, '支付宝')
    expect(alipayRow.textContent).toContain('支')
    expect(alipayRow.querySelector('.i-ph-wechat-logo')).toBeNull()
    expect(alipayRow.getAttribute('aria-checked')).toBe('false')
  })

  it('emits update:modelValue with alipay when the alipay row is clicked', async () => {
    const onUpdate = vi.fn()
    mounted = await mountPicker('wechat', onUpdate)
    await flush()

    rowWith(mounted.host, '支付宝').click()
    await flush()

    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenCalledWith('alipay')
  })

  it('moves the checked row from the modelValue prop without internal state drift', async () => {
    const onUpdate = vi.fn()
    mounted = await mountPicker('alipay', onUpdate)
    await flush()

    const alipayRow = rowWith(mounted.host, '支付宝')
    const wechatRow = rowWith(mounted.host, '微信支付')
    expect(alipayRow.getAttribute('aria-checked')).toBe('true')
    expect(wechatRow.getAttribute('aria-checked')).toBe('false')

    alipayRow.click()
    await flush()
    expect(onUpdate).toHaveBeenCalledWith('alipay')
    expect(alipayRow.getAttribute('aria-checked')).toBe('true')
    expect(wechatRow.getAttribute('aria-checked')).toBe('false')
  })
})
