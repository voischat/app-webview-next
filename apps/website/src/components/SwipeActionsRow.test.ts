// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick } from 'vue'
import SwipeActionsRow from './SwipeActionsRow.vue'

const REFERENCE_WIDTH = 375
const ZERO_TRANSFORM = 'translateX(calc(0 * var(--ui-unit)))'
const FULL_TRANSFORM = 'translateX(calc(-72 * var(--ui-unit)))'
const HALF_TRANSFORM = 'translateX(calc(-36 * var(--ui-unit)))'
const originalInnerWidth = window.innerWidth
// SAFETY: jsdom's window type omits matchMedia; the raw value is saved only to restore it after a stubbed test.
const originalMatchMedia: unknown = (window as { matchMedia?: unknown }).matchMedia

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null
let clock = 1000

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  window.innerWidth = originalInnerWidth
  Reflect.set(window, 'matchMedia', originalMatchMedia)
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

function mountRows(count = 1, viewportWidth = REFERENCE_WIDTH, disabled = false): MountedRow[] {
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
                disabled,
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

function actionsEl(row: MountedRow): HTMLElement {
  const element = row.content.parentElement?.querySelector<HTMLElement>('.swipe-actions')
  if (!element) throw new Error('swipe actions are missing')
  return element
}

function actionButton(label = 'Delete'): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  if (!button) throw new Error('swipe action button is missing')
  return button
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

describe('SwipeActionsRow', () => {
  it('renders circular fit-content overlay buttons that stay focusable with labels', () => {
    mountRows()
    const actions = document.querySelector<HTMLElement>('.swipe-actions')
    const button = actionButton()
    expect(actions?.classList.contains('pointer-events-none')).toBe(true)
    expect(actions?.classList.contains('absolute')).toBe(true)
    expect(actions?.classList.contains('items-center')).toBe(true)
    expect(button.classList.contains('rounded-full')).toBe(true)
    expect(button.classList.contains('shadow-sm')).toBe(true)
    expect(button.classList.contains('p-2.5')).toBe(true)
    expect(button.tabIndex).toBe(0)
    expect(button.style.transform).toBe('')
    expect(button.querySelector('.i-ph-trash-simple')).not.toBeNull()
  })

  it('keeps the content at rest and the overlay hidden while closed', () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)
    expect(row.content.style.transform).toBe(ZERO_TRANSFORM)
    expect(actions.style.opacity).toBe('0')
    expect(actions.style.transform).toBe('')
    expect(actionButton().classList.contains('pointer-events-none')).toBe(true)
  })

  it('translates the content with the drag while the overlay fades in', async () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)
    const capture = vi.spyOn(row.content, 'setPointerCapture')

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    expect(capture).not.toHaveBeenCalled()
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 64, clientY: 100 }))
    expect(capture).toHaveBeenCalledWith(1)
    await nextTick()
    expect(row.content.style.transform).toBe(HALF_TRANSFORM)
    expect(actions.style.opacity).toBe('0.5')
    expect(actions.style.transform).toBe('')
    expect(row.content.parentElement?.classList.contains('swipe-row-dragging')).toBe(true)

    window.dispatchEvent(pointerEvent('pointermove', { clientX: 28, clientY: 100 }))
    await nextTick()
    expect(row.content.style.transform).toBe(FULL_TRANSFORM)
    expect(actions.style.opacity).toBe('1')

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(row.content.parentElement?.classList.contains('swipe-row-dragging')).toBe(false)
    expect(isOpen(row)).toBe(true)
    expect(row.content.style.transform).toBe(FULL_TRANSFORM)
    expect(actions.style.opacity).toBe('1')
    expect(actionButton().classList.contains('pointer-events-auto')).toBe(true)
  })

  it('caps the content travel and the fade at full reveal during long drags', async () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: -40, clientY: 100 }))
    await nextTick()
    expect(row.content.style.transform).toBe(FULL_TRANSFORM)
    expect(actions.style.opacity).toBe('1')
    expect(actions.style.transform).toBe('')

    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()
    expect(isOpen(row)).toBe(true)
  })

  it('slides the content back to rest on a rightward drag past the close threshold', async () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)
    await drag(row, [{ x: 50 }])

    await drag(row, [{ x: 140 }, { x: 145 }])

    expect(isOpen(row)).toBe(false)
    expect(actions.style.opacity).toBe('0')
    expect(row.content.style.transform).toBe(ZERO_TRANSFORM)
  })

  it('snaps back to rest on a wobble below both thresholds', async () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)

    await drag(row, [{ x: 90 }])

    expect(isOpen(row)).toBe(false)
    expect(actions.style.opacity).toBe('0')
    expect(actions.style.transform).toBe('')
    expect(row.content.style.transform).toBe(ZERO_TRANSFORM)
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
    const actions = actionsEl(row)
    await drag(row, [{ x: 50 }])

    await drag(row, [{ x: 60 }, { x: 55 }])

    expect(isOpen(row)).toBe(true)
    expect(actions.style.opacity).toBe('1')
    expect(row.content.style.transform).toBe(FULL_TRANSFORM)
  })

  it('leaves a plain click uncaptured so it reaches the row content', async () => {
    useClock()
    const row = mountRows()[0]!
    const capture = vi.spyOn(row.content, 'setPointerCapture')

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 104, clientY: 103 }))
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(capture).not.toHaveBeenCalled()
    expect(isOpen(row)).toBe(false)
    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    expect(row.childClick).toHaveBeenCalledTimes(1)
  })

  it('locks to vertical gestures and lets the list scroll without opening', async () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)

    row.content.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 104, clientY: 160 }))
    window.dispatchEvent(pointerEvent('pointermove', { clientX: 40, clientY: 260 }))
    await nextTick()
    expect(actions.style.opacity).toBe('0')
    expect(row.content.style.transform).toBe(ZERO_TRANSFORM)
    window.dispatchEvent(pointerEvent('pointerup'))
    await flush()

    expect(isOpen(row)).toBe(false)
    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    expect(row.childClick).toHaveBeenCalled()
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
    expect(row.content.style.transform).toBe(ZERO_TRANSFORM)

    row.content.querySelector<HTMLButtonElement>('.row-content')?.click()
    expect(row.childClick).toHaveBeenCalled()
  })

  it('runs the action handler and closes the row from the revealed button', async () => {
    useClock()
    const row = mountRows()[0]!
    const actions = actionsEl(row)
    await drag(row, [{ x: 50 }])

    actionButton().click()
    await flush()

    expect(row.onSelect).toHaveBeenCalledTimes(1)
    expect(isOpen(row)).toBe(false)
    expect(actions.style.opacity).toBe('0')
  })

  it('ignores a disabled action button', async () => {
    useClock()
    const rows = mountRows(1, REFERENCE_WIDTH, true)
    const button = actionButton()
    expect(button.disabled).toBe(true)

    button.click()
    await flush()

    expect(rows[0]!.onSelect).not.toHaveBeenCalled()
    expect(isOpen(rows[0]!)).toBe(false)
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
    const actions = actionsEl(row)

    row.content.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 }),
    )
    row.content.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 2, isPrimary: false, clientX: 100, clientY: 100 }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, clientX: 64, clientY: 100 }))
    await nextTick()
    expect(actions.style.opacity).toBe('0')
    expect(row.content.style.transform).toBe(ZERO_TRANSFORM)
    window.dispatchEvent(pointerEvent('pointercancel', { pointerId: 2 }))
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 64, clientY: 100 }))
    await nextTick()
    expect(actions.style.opacity).toBe('0.5')
    expect(row.content.style.transform).toBe(HALF_TRANSFORM)
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1 }))
    await flush()

    expect(isOpen(row)).toBe(true)
    expect(row.content.style.transform).toBe(FULL_TRANSFORM)
  })

  it('handles reduced motion purely in CSS without consulting matchMedia', async () => {
    useClock()
    const matchMedia = vi.fn(() => ({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }))
    Reflect.set(window, 'matchMedia', matchMedia)
    const row = mountRows()[0]!
    const actions = actionsEl(row)

    await drag(row, [{ x: 64 }])

    expect(matchMedia).not.toHaveBeenCalled()
    expect(isOpen(row)).toBe(true)
    expect(actions.style.opacity).toBe('1')
    expect(actions.style.transform).toBe('')
    expect(row.content.style.transform).toBe(FULL_TRANSFORM)
  })
})
