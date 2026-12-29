// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import RechargeDemoHub from './index.vue'

const apiMocks = vi.hoisted(() => ({
  fetchMockEmergencyQuota: vi.fn(),
  resetMockEmergencyQuota: vi.fn(),
}))

vi.mock('~/api/emergency-quota', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  apiMocks.fetchMockEmergencyQuota.mockReset()
  apiMocks.resetMockEmergencyQuota.mockReset()
  showToast.mockReset()
})

async function mountHub() {
  apiMocks.fetchMockEmergencyQuota.mockResolvedValue({
    remaining: 2,
    totalPurchased: 75,
    totalUsed: 73,
    updatedAt: Date.now(),
  })
  mounted = await mountPage(RechargeDemoHub, {
    path: '/devices/:id/emergency-contacts/recharge',
    url: '/devices/1/emergency-contacts/recharge',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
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

describe('recharge demo hub', () => {
  it('lists every proposal entry with the mock quota', async () => {
    const page = await mountHub()

    const text = page.host.textContent ?? ''
    expect(text).toContain('剩余通知次数')
    expect(text).toContain('方案 A')
    expect(text).toContain('方案 B')
    expect(text).toContain('方案 C')
    expect(text).toContain('方案 D')
    expect(text).toContain('方案 E')
  })

  it('resets the mock store after confirmation', async () => {
    const page = await mountHub()

    const resetButton = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (item) => item.textContent?.trim() === '重置演示数据',
    )
    if (!resetButton) throw new Error('reset button is missing')
    resetButton.click()
    await flush()

    modalButton('确认').click()
    await flush()

    expect(apiMocks.resetMockEmergencyQuota).toHaveBeenCalledWith(1)
    expect(showToast).toHaveBeenCalled()
  })
})
