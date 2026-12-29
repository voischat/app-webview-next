// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, h, shallowRef } from 'vue'
import type { EmergencyRechargePackage } from '~/api/emergency-quota'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import PackageGrid from './package-grid.vue'

const FIXTURE: EmergencyRechargePackage[] = [
  { id: 'ecr-10', count: 10, bonusCount: 0, priceFen: 600 },
  { id: 'ecr-50', count: 50, bonusCount: 5, priceFen: 2500, badge: 'value' },
  { id: 'ecr-100', count: 100, bonusCount: 15, priceFen: 4500, badge: 'recommend' },
  { id: 'ecr-200', count: 200, bonusCount: 40, priceFen: 8000 },
]

const onSelect = vi.fn()

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  onSelect.mockReset()
})

async function mountGrid(initialSelectedId: string | null): Promise<MountedPage> {
  const selectedId = shallowRef(initialSelectedId)
  const host = defineComponent({
    setup() {
      return () =>
        h(PackageGrid, {
          packages: FIXTURE,
          selectedId: selectedId.value,
          locale: 'zh-CN',
          onSelect: (id: string) => {
            onSelect(id)
            selectedId.value = id
          },
        })
    },
  })
  mounted = await mountPage(host, { path: '/', url: '/', locale: 'zh-CN' })
  await flush()
  return mounted
}

function cardButtons(page: HTMLElement): HTMLButtonElement[] {
  return [...page.querySelectorAll<HTMLButtonElement>('button')].filter((item) =>
    item.textContent?.includes('次'),
  )
}

function cardById(page: HTMLElement, id: string): HTMLButtonElement {
  const pkg = FIXTURE.find((item) => item.id === id)
  if (!pkg) throw new Error(`fixture package ${id} is missing`)
  const button = cardButtons(page).find((item) => item.textContent?.includes(`${pkg.count} 次`))
  if (!button) throw new Error(`card ${id} is missing`)
  return button
}

function toggleButton(page: HTMLElement): HTMLButtonElement {
  const button = page.querySelector<HTMLButtonElement>('button[aria-expanded]')
  if (!button) throw new Error('expander toggle is missing')
  return button
}

describe('emergency recharge package grid', () => {
  it('renders the first three packages collapsed and expands the fourth from the toggle', async () => {
    const page = await mountGrid('ecr-100')

    expect(page.host.textContent).toContain('100 次')
    expect(page.host.textContent).not.toContain('200 次')
    expect(toggleButton(page.host).getAttribute('aria-expanded')).toBe('false')

    toggleButton(page.host).click()
    await flush()

    expect(page.host.textContent).toContain('200 次')
    expect(toggleButton(page.host).getAttribute('aria-expanded')).toBe('true')
  })

  it('emits select on card click and tracks the pressed state from selectedId', async () => {
    const page = await mountGrid('ecr-100')

    expect(cardById(page.host, 'ecr-100').getAttribute('aria-pressed')).toBe('true')
    expect(cardById(page.host, 'ecr-100').className).toContain('ring-2')
    expect(cardById(page.host, 'ecr-50').getAttribute('aria-pressed')).toBe('false')

    cardById(page.host, 'ecr-50').click()
    await flush()

    expect(onSelect).toHaveBeenCalledWith('ecr-50')
    expect(cardById(page.host, 'ecr-50').getAttribute('aria-pressed')).toBe('true')
    expect(cardById(page.host, 'ecr-50').className).toContain('ring-2')
    expect(cardById(page.host, 'ecr-100').getAttribute('aria-pressed')).toBe('false')
  })

  it('renders badges from the fixture and derives the per-credit hint', async () => {
    const page = await mountGrid('ecr-100')

    const recommend = cardById(page.host, 'ecr-100')
    expect(recommend.textContent).toContain('推荐')
    expect(recommend.textContent).toContain('送 15 次')
    expect(recommend.textContent).toContain('约 ¥0.39/次')

    const value = cardById(page.host, 'ecr-50')
    expect(value.textContent).toContain('划算')
    expect(value.textContent).toContain('送 5 次')

    const plain = cardById(page.host, 'ecr-10')
    expect(plain.textContent).not.toContain('推荐')
    expect(plain.textContent).not.toContain('划算')
    expect(plain.textContent).not.toContain('送')
  })

  it('auto-expands on mount when the selected package sits beyond the first three', async () => {
    const page = await mountGrid('ecr-200')

    expect(page.host.textContent).toContain('200 次')
    expect(toggleButton(page.host).getAttribute('aria-expanded')).toBe('true')
  })
})
