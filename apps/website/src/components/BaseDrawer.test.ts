// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, shallowRef } from 'vue'
import BaseDrawer from './BaseDrawer.vue'

/** The sheet's height while a drag follows the pointer; jsdom lays nothing out. */
const SHEET_HEIGHT = 300

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountDrawer(options: { label?: string; hidden?: boolean } = {}) {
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

/** A pointer gesture on the grabber: down at 100, through each `moves` y, then up. */
async function drag(moves: number[]): Promise<void> {
  const button = grabber()
  button.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100, bubbles: true }))
  for (const y of moves) {
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: y }))
  }
  window.dispatchEvent(new MouseEvent('pointerup'))
  await flush()
}

/** jsdom lays nothing out, so a drag would read a zero height; give the sheet one. */
function giveSheetHeight(): void {
  // SAFETY: the drawer reads only `height` from the rect during a drag.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    height: SHEET_HEIGHT,
  } as DOMRect)
}

describe('BaseDrawer', () => {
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

    // No closed state: a tap only moves between open and the strip.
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

    // Upward: the pointer ends above where it went down.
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
})
