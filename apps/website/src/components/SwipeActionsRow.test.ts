// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick } from 'vue'
import SWIPE_ROW_SOURCE from './SwipeActionsRow.vue?raw'
import SwipeActionsRow from './SwipeActionsRow.vue'

const REVEAL = 72
const REFERENCE_WIDTH = 375
const originalInnerWidth = window.innerWidth

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null
let clock = 1000

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  window.innerWidth = originalInnerWidth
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

interface MountedRow {
  content: HTMLElement
  onSelect: ReturnType<typeof vi.fn>
  childClick: ReturnType<typeof vi.fn>
}

function mountRows(count = 1, viewportWidth = REFERENCE_WIDTH): MountedRow[] {
  const rows = Array.from({ length: count }, () => ({
    onSelect: vi.fn(),
    childClick: vi.fn(),
  }))
  const host = document.createElement('div')
  document.body.append(host)
  window.innerWidth = viewportWidth
  const app = createApp({
    render: () =>
      rows.map((row) =>
        h(
          SwipeActionsRow,
          {
            actions: [
              {
                icon: 'i-ph-trash-simple',
                label: 'Delete',
                tone: 'danger',
                onSelect: row.onSelect,
              },
            ],
          },
          {
            default: () =>
              h('button', { type: 'button', class: 'row-content', onClick: row.childClick }, 'Row'),
          },
        ),
      ),
  })
  app.mount(host)
  active = { app, host }
  return rows.map((row, index) => ({
    ...row,
    content: host.querySelectorAll<HTMLElement>('.swipe-content')[index]!,
  }))
}

function isOpen(row: MountedRow): boolean {
  return row.content.parentElement?.classList.contains('swipe-row-open') ?? false
}

function pointerEvent(
  type: string,
  options: { pointerId?: number; isPrimary?: boolean; clientX?: number; clientY?: number } = {},
): PointerEvent {
  return new PointerEvent(type, {
    pointerId: options.pointerId ?? 1,
    isPrimary: options.isPrimary ?? true,
    clientX: options.clientX ?? 0,
    clientY: options.clientY ?? 0,
    bubbles: true,
  })
}

async function drag(
  row: MountedRow,
  moves: Array<{ x: number; y?: number }>,
  options: { startX?: number; pointerId?: number } = {},
): Promise<void> {
  const pointerId = options.pointerId ?? 1
  const startX = options.startX ?? 100
  row.content.dispatchEvent(
    pointerEvent('pointerdown', { pointerId, clientX: startX, clientY: 100 }),
  )
  for (const move of moves) {
    window.dispatchEvent(
      pointerEvent('pointermove', { pointerId, clientX: move.x, clientY: move.y ?? 100 }),
    )
  }
  window.dispatchEvent(pointerEvent('pointerup', { pointerId }))
  await flush()
}

function translateX(row: MountedRow): number {
  const value = row.content.style.transform
  const match = /^translateX\((-?[\d.]+)px\)$/.exec(value)
  if (!match) throw new Error(`unexpected transform: ${value}`)
  return Number(match[1])
}

describe('SwipeActionsRow', () => {
  it('binds the reveal width as ui units and scales the drag fallback with them', () => {
    expect(SWIPE_ROW_SOURCE).toContain(
      'calc(${props.actions.length * ACTION_WIDTH} * var(--ui-unit))',
    )
    expect(SWIPE_ROW_SOURCE).toContain('ACTION_WIDTH * uiScale()')
  })

  it('hides the action layer until the row is dragged or open', async () => {
    useClock()
    const row = mountRows()[0]!
    const root = row.content.parentElement!
    expect(root.querySelector('.swipe-actions')).not.toBeNull()
    expect(root.classList.contains('swipe-row-open')).toBe(false)
    expect(root.classList.contains('swipe-row-dragging')).toBe(false)
    expect(SWIPE_ROW_SOURCE).toContain(
      '.swipe-row:not(.swipe-row-open):not(.swipe-row-dragging) .swipe-actions',
    )

    vi.spyOn(row.content, 'setPointerCapture').mockImplementation(() => {})
    const pointerId = 1
    row.content.dispatchEvent(
      pointerEvent('pointerdown', { pointerId, clientX: 100, clientY: 100 }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId, clientX: 70, clientY: 100 }))
    await nextTick()
    expect(root.classList.contains('swipe-row-dragging')).toBe(true)
    window.dispatchEvent(pointerEvent('pointerup', { pointerId }))
    await flush()
    expect(root.classList.contains('swipe-row-dragging')).toBe(false)
    expect(root.classList.contains('swipe-row-open')).toBe(true)
  })

  it('keeps the action buttons in the DOM and keyboard focusable with labels', () => {
    mountRows()
    const button = document.querySelector<HTMLButtonElement>('button[aria-label="Delete"]')
    expect(button).not.toBeNull()
    expect(button?.tabIndex).toBe(0)
    expect(button?.querySelector('.i-ph-trash-simple')).not.toBeNull()
  })

  it('translates 1:1 during a horizontal drag and opens past the threshold', async () => {
    useClock()
    const row = mountRows()[0]!
    const capture = vi.spyOn(row.content, 'setPointerCapture')

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    expect(capture).toHaveBeenCalledWith(1)
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 50, clientY: 100 }))
    expect(row.content.style.transition).toBe('none')
    expect(translateX(row)).toBe(-50)

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(row.content.style.transition).toBe('')
    expect(row.content.style.transform).toBe('')
    expect(isOpen(row)).toBe(true)
  })

  it('closes again on a rightward drag past the close threshold', async () => {
    useClock()
    const row = mountRows()[0]!
    await drag(row, [{ x: 50 }])

    await drag(row, [{ x: 140 }, { x: 145 }])

    expect(isOpen(row)).toBe(false)
  })

  it('snaps back to the closed state on a wobble below both thresholds', async () => {
    useClock()
    const row = mountRows()[0]!

    await drag(row, [{ x: 90 }])

    expect(isOpen(row)).toBe(false)
    expect(row.content.style.transform).toBe('')
  })

  it('opens on a short leftward flick and ignores a flick that went idle', async () => {
    useClock()
    const row = mountRows()[0]!

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 90, clientY: 100 }))
    advance(16)
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 78, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(isOpen(row)).toBe(true)

    await drag(row, [{ x: 140 }])
    expect(isOpen(row)).toBe(false)

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 80, clientY: 100 }))
    advance(300)
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(isOpen(row)).toBe(false)
  })

  it('keeps a half-open row open on a slow drag below the close threshold', async () => {
    useClock()
    const row = mountRows()[0]!
    await drag(row, [{ x: 50 }])

    await drag(row, [{ x: 60 }, { x: 55 }])

    expect(isOpen(row)).toBe(true)
  })

  it('locks to vertical gestures and lets the list scroll without opening', async () => {
    useClock()
    const row = mountRows()[0]!

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 104, clientY: 160 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 40, clientY: 260 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(row.content.style.transform).toBe('')
    expect(isOpen(row)).toBe(false)
    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    expect(row.childClick).toHaveBeenCalled()
  })

  it('scales the rubber band with the viewport at 414px', async () => {
    useClock()
    const row = mountRows()[0]!
    window.innerWidth = 414
    const reveal = REVEAL * (414 / 375)

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: -40, clientY: 100 }))
    const overshoot = 140 - reveal
    expect(translateX(row)).toBeCloseTo(
      -reveal - (overshoot * reveal * 0.55) / (reveal + 0.55 * overshoot),
      1,
    )

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(isOpen(row)).toBe(true)
    expect(row.content.style.transform).toBe('')
  })

  it('rubber-bands past the reveal width instead of exceeding it', async () => {
    useClock()
    const row = mountRows()[0]!

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: -40, clientY: 100 }))
    const overshoot = 140 - REVEAL
    expect(translateX(row)).toBeCloseTo(
      -REVEAL - (overshoot * REVEAL * 0.55) / (REVEAL + 0.55 * overshoot),
      1,
    )

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(row.content.style.transform).toBe('')
    expect(isOpen(row)).toBe(true)

    await drag(row, [{ x: 100 }], { startX: 0 })
    expect(isOpen(row)).toBe(false)
    expect(row.content.style.transform).toBe('')
  })

  it('closes on a content tap while open and suppresses the row click', async () => {
    useClock()
    const row = mountRows()[0]!
    await drag(row, [{ x: 50 }])

    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    expect(row.childClick).not.toHaveBeenCalled()
    expect(isOpen(row)).toBe(true)

    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    await flush()

    expect(row.childClick).not.toHaveBeenCalled()
    expect(isOpen(row)).toBe(false)

    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    expect(row.childClick).toHaveBeenCalled()
  })

  it('runs the action handler and closes the row from the revealed button', async () => {
    useClock()
    const row = mountRows()[0]!
    await drag(row, [{ x: 50 }])

    const button = document.querySelector<HTMLButtonElement>('button[aria-label="Delete"]')
    if (!button) throw new Error('delete button is missing')
    button.click()
    await flush()

    expect(row.onSelect).toHaveBeenCalledTimes(1)
    expect(isOpen(row)).toBe(false)
  })

  it('keeps only one row open across instances', async () => {
    useClock()
    const rows = mountRows(2)

    await drag(rows[0]!, [{ x: 50 }])
    expect(isOpen(rows[0]!)).toBe(true)
    expect(isOpen(rows[1]!)).toBe(false)

    await drag(rows[1]!, [{ x: 50 }])
    expect(isOpen(rows[0]!)).toBe(false)
    expect(isOpen(rows[1]!)).toBe(true)
  })

  it('ignores secondary pointers while a drag is active', async () => {
    useClock()
    const row = mountRows()[0]!

    row.content.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }),
    )
    row.content.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 2, isPrimary: false, clientX: 100, clientY: 100 }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, clientX: 50, clientY: 100 }))
    expect(row.content.style.transform).toBe('')
    window.dispatchEvent(pointerEvent('pointercancel', { pointerId: 2 }))
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 100 }))
    expect(translateX(row)).toBe(-50)
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1 }))
    await flush()

    expect(isOpen(row)).toBe(true)
    expect(row.content.style.transform).toBe('')
  })
})
