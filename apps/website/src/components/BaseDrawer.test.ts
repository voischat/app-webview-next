// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, shallowRef } from 'vue'
import BASE_DRAWER_SOURCE from './BaseDrawer.vue?raw'
import BaseDrawer from './BaseDrawer.vue'

const SHEET_HEIGHT = 300

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null
let clock = 1000

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  vi.restoreAllMocks()
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function useClock(): void {
  clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
}

function advance(ms: number): void {
  clock += ms
}

function mountDrawer(options: { label?: string; hidden?: boolean } = {}) {
  useClock()
  const collapsed = shallowRef(false)
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(
        BaseDrawer,
        {
          label: options.label ?? 'Coordinates',
          hidden: options.hidden,
          collapsed: collapsed.value,
          'onUpdate:collapsed': (value: boolean) => {
            collapsed.value = value
          },
        },
        { default: () => h('p', 'Content') },
      ),
  })
  app.mount(host)
  active = { app, host }
  return { collapsed }
}

function drawerEl(): HTMLElement {
  const drawer = document.querySelector<HTMLElement>('[role="region"]')
  if (!drawer) throw new Error('drawer is missing')
  return drawer
}

function grabber(): HTMLButtonElement {
  const button = drawerEl().querySelector<HTMLButtonElement>('button[aria-expanded]')
  if (!button) throw new Error('grabber is missing')
  return button
}

const isFolded = () => drawerEl().classList.contains('base-drawer-collapsed')

function pointerEvent(
  type: string,
  options: { pointerId?: number; isPrimary?: boolean; clientY?: number } = {},
): PointerEvent {
  return new PointerEvent(type, {
    pointerId: options.pointerId ?? 1,
    isPrimary: options.isPrimary ?? true,
    clientY: options.clientY ?? 0,
    bubbles: true,
  })
}

async function drag(
  moves: number[],
  options: { startY?: number; pointerId?: number } = {},
): Promise<void> {
  const pointerId = options.pointerId ?? 1
  grabber().dispatchEvent(
    pointerEvent('pointerdown', { pointerId, isPrimary: true, clientY: options.startY ?? 100 }),
  )
  for (const y of moves) {
    window.dispatchEvent(pointerEvent('pointermove', { pointerId, clientY: y }))
  }
  window.dispatchEvent(pointerEvent('pointerup', { pointerId }))
  await flush()
}

function giveSheetHeight(): void {
  // SAFETY: the drawer reads only `height` from the rect during a drag.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    height: SHEET_HEIGHT,
  } as DOMRect)
}

function translateY(): number {
  const value = drawerEl().style.transform
  const match = /^translateY\((-?[\d.]+)px\)$/.exec(value)
  if (!match) throw new Error(`unexpected transform: ${value}`)
  return Number(match[1])
}

describe('BaseDrawer', () => {
  it('leaves sheet enter and leave timing to base.css and shortens collapse', () => {
    expect(BASE_DRAWER_SOURCE).not.toMatch(/\.base-drawer\s*\{\s*transition:/)
    expect(BASE_DRAWER_SOURCE).toContain(
      '.base-drawer:not(.sheet-enter-active):not(.sheet-leave-active)',
    )
    expect(BASE_DRAWER_SOURCE).toContain('transition: transform 320ms var(--ease-drawer);')
    expect(BASE_DRAWER_SOURCE).toContain(
      '.base-drawer-collapsed:not(.sheet-enter-active):not(.sheet-leave-active)',
    )
    expect(BASE_DRAWER_SOURCE).toContain('transition: transform 180ms var(--ease-out);')
    expect(BASE_DRAWER_SOURCE).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.base-drawer:not\(\.sheet-enter-active\):not\(\.sheet-leave-active\)\s*\{\s*transition: none;/,
    )
  })

  it('keeps the collapsed peek in ui units on the CSS and the drag math side', () => {
    expect(BASE_DRAWER_SOURCE).toContain('translateY(calc(100% - calc(32 * var(--ui-unit))))')
    expect(BASE_DRAWER_SOURCE).toContain('DRAWER_PEEK * uiScale()')
  })

  it('keeps the grabber band slim but tappable and the bottom inset thin', () => {
    expect(BASE_DRAWER_SOURCE).toContain('h-8 w-full flex flex-none touch-none')
    expect(BASE_DRAWER_SOURCE).toContain('pb-[0.25rem]')
    expect(BASE_DRAWER_SOURCE).not.toContain('safe-area-inset-bottom')
  })

  it('names the sheet, renders its content and discloses itself from the grabber', async () => {
    mountDrawer()
    await flush()

    expect(drawerEl().getAttribute('aria-label')).toBe('Coordinates')
    expect(drawerEl().textContent).toContain('Content')
    expect(grabber().getAttribute('aria-label')).toBe('Coordinates')
    expect(grabber().getAttribute('aria-expanded')).toBe('true')
    expect(drawerEl().querySelector('.i-ph-x')).toBeNull()
  })

  it('folds to its strip on a grabber tap and opens again on the next one', async () => {
    const { collapsed } = mountDrawer()
    await flush()

    grabber().click()
    await flush()

    expect(collapsed.value).toBe(true)
    expect(isFolded()).toBe(true)
    expect(grabber().getAttribute('aria-expanded')).toBe('false')

    grabber().click()
    await flush()

    expect(collapsed.value).toBe(false)
    expect(isFolded()).toBe(false)
  })

  it('folds on a downward drag and opens from the strip on an upward drag', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()

    await drag([130, 160])
    expect(collapsed.value).toBe(true)

    await drag([60, 40])
    expect(collapsed.value).toBe(false)
  })

  it('snaps back when the drag is only a wobble', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer({ hidden: false })
    collapsed.value = true
    await flush()

    await drag([110, 120])

    expect(collapsed.value).toBe(true)
    expect(drawerEl().style.transform).toBe('')
  })

  it('steps out of view while another sheet owns the map', async () => {
    mountDrawer({ hidden: true })
    await flush()

    expect(drawerEl().classList.contains('base-drawer-hidden')).toBe(true)
    expect(grabber().tabIndex).toBe(-1)
  })

  it('captures the active pointer on the root and writes the offset directly during a drag', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()
    const capture = vi.spyOn(drawerEl(), 'setPointerCapture')

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    expect(capture).toHaveBeenCalledWith(1)

    window.dispatchEvent(pointerEvent('pointermove', { clientY: 125 }))
    expect(drawerEl().style.transition).toBe('none')
    expect(drawerEl().style.transform).toBe('translateY(25px)')

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(drawerEl().style.transition).toBe('')
    expect(drawerEl().style.transform).toBe('')
    expect(collapsed.value).toBe(false)
  })

  it('ignores secondary pointers and non-primary presses while a drag is active', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()

    grabber().dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 2, isPrimary: false, clientY: 100 }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, clientY: 200 }))
    expect(drawerEl().style.transform).toBe('')
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 2 }))

    grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientY: 100 }))
    grabber().dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 2, isPrimary: false, clientY: 100 }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, clientY: 200 }))
    window.dispatchEvent(pointerEvent('pointercancel', { pointerId: 2 }))
    expect(drawerEl().style.transform).toBe('')

    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientY: 125 }))
    expect(drawerEl().style.transform).toBe('translateY(25px)')

    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1 }))
    await flush()

    expect(collapsed.value).toBe(false)
    expect(drawerEl().style.transform).toBe('')
  })

  it('expands a collapsed drawer on an upward flick shorter than the drag threshold', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    collapsed.value = true
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    advance(16)
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 88 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(collapsed.value).toBe(false)
  })

  it('collapses an expanded drawer on a downward flick shorter than the drag threshold', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    advance(16)
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 114 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(collapsed.value).toBe(true)
  })

  it('keeps the drawer state on a slow short drag below both thresholds', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    collapsed.value = true
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    advance(250)
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 88 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(collapsed.value).toBe(true)
  })

  it('ignores a flick that went idle before release', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    collapsed.value = true
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    advance(16)
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 80 }))
    advance(300)
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(collapsed.value).toBe(true)
  })

  it('rubber-bands past both sheet bounds and clears the inline offset on release', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 0 }))
    expect(translateY()).toBeCloseTo(-46.48, 2)
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(collapsed.value).toBe(false)
    expect(drawerEl().style.transform).toBe('')

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 500 }))
    expect(translateY()).toBeCloseTo(346.48, 2)
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(collapsed.value).toBe(true)
    expect(drawerEl().style.transform).toBe('')
  })

  it('starts from the live presentation transform when a drag begins', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()
    const element = drawerEl()
    element.style.transform = 'matrix(1, 0, 0, 1, 0, 120)'

    grabber().dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 120 }))
    expect(element.style.transform).toBe('translateY(140px)')

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(collapsed.value).toBe(false)
    expect(element.style.transform).toBe('')
  })

  it('treats a wobble inside the tap slop as a tap and suppresses the click after a real drag', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()
    const button = grabber()

    button.dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 104 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    button.click()
    await flush()
    expect(collapsed.value).toBe(true)

    button.dispatchEvent(pointerEvent('pointerdown', { clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 40 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    button.click()
    await flush()
    expect(collapsed.value).toBe(false)
  })
})

describe('BaseDrawer lost release recovery', () => {
  beforeEach(() => {
    // SAFETY: jsdom's setPointerCapture accepts only pointer id 1 and throws NotFoundError otherwise.
    vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(() => {})
  })

  it('finishes a drag whose release was lost when the next primary pointer arrives', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    collapsed.value = true
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientY: 40 }))
    expect(drawerEl().style.transform).toMatch(/^translateY\(/)

    window.dispatchEvent(pointerEvent('pointerdown', { pointerId: 7, clientY: 30 }))
    await flush()

    expect(collapsed.value).toBe(false)
    expect(drawerEl().style.transition).toBe('')
    expect(drawerEl().style.transform).toBe('')
  })

  it('only unwedges when the lost release never moved the drawer', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    collapsed.value = true
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointerdown', { pointerId: 7, clientY: 30 }))
    await flush()

    expect(collapsed.value).toBe(true)
    expect(drawerEl().style.transition).toBe('')
    expect(drawerEl().style.transform).toBe('')
  })

  it('keeps the drag running for secondary pointers and the dragging pointer itself', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientY: 145 }))
    expect(drawerEl().style.transform).toBe('translateY(45px)')

    window.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 2, isPrimary: false, clientY: 30 }),
    )
    expect(drawerEl().style.transform).toBe('translateY(45px)')

    window.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientY: 30 }))
    expect(drawerEl().style.transform).toBe('translateY(45px)')

    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1 }))
    await flush()
    expect(collapsed.value).toBe(true)
    expect(drawerEl().style.transform).toBe('')
  })

  it('lets a fresh press on the grabber finish the wedged drag and start a new one', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    await flush()

    grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientY: 190 }))
    expect(drawerEl().style.transform).toBe('translateY(90px)')

    grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId: 2, clientY: 190 }))
    await flush()
    expect(collapsed.value).toBe(true)
    expect(drawerEl().style.transition).toBe('')
    expect(drawerEl().style.transform).toBe('')

    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, clientY: 120 }))
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 2 }))
    await flush()
    expect(collapsed.value).toBe(false)
    expect(drawerEl().style.transform).toBe('')
  })

  it('recovers every stuck drag to the same resting state', async () => {
    giveSheetHeight()
    const { collapsed } = mountDrawer()
    collapsed.value = true
    await flush()

    for (const pointerId of [1, 2]) {
      grabber().dispatchEvent(pointerEvent('pointerdown', { pointerId, clientY: 100 }))
      window.dispatchEvent(pointerEvent('pointermove', { pointerId, clientY: 40 }))
      window.dispatchEvent(pointerEvent('pointerdown', { pointerId: pointerId + 10, clientY: 30 }))
      await flush()
      expect(collapsed.value).toBe(false)
      expect(drawerEl().style.transition).toBe('')
      expect(drawerEl().style.transform).toBe('')
    }
  })
})
