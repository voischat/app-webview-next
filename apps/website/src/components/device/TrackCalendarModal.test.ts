// @vitest-environment jsdom
import { checkPattern } from '@ui-sdk/core/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import TRACK_CALENDAR_SOURCE from './TrackCalendarModal.vue?raw'
import TrackCalendarModal from './TrackCalendarModal.vue'

function createAnimationStub() {
  return {
    cancel() {},
    pause() {},
    commitStyles() {},
    currentTime: 0,
    startTime: 0,
    onfinish: null,
  }
}

if (!('getAnimations' in Element.prototype)) {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
}

if (!('animate' in Element.prototype)) {
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value: () => createAnimationStub(),
  })
}

Element.prototype.scrollIntoView = () => {}
Element.prototype.checkVisibility = () => true

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

window.ResizeObserver = ResizeObserverStub

const testingStyles = document.createElement('style')
testingStyles.setAttribute('data-ui-sdk-testing', '')
testingStyles.textContent = '[popover][data-open]{display:block!important}'
document.head.append(testingStyles)

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        device: { selectDate: 'Select date' },
      },
    },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

const originalInnerWidth = window.innerWidth

beforeEach(() => {
  window.innerWidth = 375
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true, advanceTimeDelta: 5 })
  vi.setSystemTime(new Date(2026, 10, 16, 10, 0, 0))
})

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  window.innerWidth = originalInnerWidth
  vi.useRealTimers()
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountCalendar(options: { open?: boolean; value: string | null }) {
  const open = shallowRef(options.open ?? true)
  const value = shallowRef<string | null>(options.value)
  const cancels: number[] = []
  const confirms: string[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(TrackCalendarModal, {
        open: open.value,
        value: value.value,
        onCancel: () => {
          cancels.push(1)
          open.value = false
        },
        onConfirm: (date: string) => {
          confirms.push(date)
          open.value = false
        },
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { open, cancels, confirms }
}

function dialogContent(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
}

function calendarDays(): HTMLElement[] {
  const content = dialogContent()
  if (!content) return []
  return Array.from(content.querySelectorAll<HTMLElement>('[data-slot="calendar-day"]'))
}

function calendarDay(value: string): HTMLElement {
  const day = calendarDays().find((element) => element.getAttribute('data-value') === value)
  if (!day) throw new Error(`calendar day ${value} is missing`)
  return day
}

function hasCalendarDay(value: string): boolean {
  return calendarDays().some((element) => element.getAttribute('data-value') === value)
}

function calendarHeadingText(): string {
  const heading = dialogContent()?.querySelector<HTMLElement>('.cal-viewport h2')
  if (!heading) throw new Error('calendar heading is missing')
  return heading.textContent?.trim() ?? ''
}

function calendarViewport(): HTMLElement {
  const viewport = dialogContent()?.querySelector<HTMLElement>('.cal-viewport')
  if (!viewport) throw new Error('calendar viewport is missing')
  return viewport
}

function pointerEvent(type: string, options: PointerEventInit = {}): PointerEvent {
  return new PointerEvent(type, { bubbles: true, ...options })
}

function pressOutside(): void {
  document.body.dispatchEvent(
    pointerEvent('pointerdown', {
      pointerType: 'mouse',
      button: 0,
      clientX: 4,
      clientY: 4,
      cancelable: true,
    }),
  )
  document.body.dispatchEvent(
    pointerEvent('pointerup', {
      pointerType: 'mouse',
      button: 0,
      clientX: 4,
      clientY: 4,
      cancelable: true,
    }),
  )
}

function swipeViewport(dx: number): void {
  const viewport = calendarViewport()
  viewport.dispatchEvent(
    pointerEvent('pointerdown', { pointerId: 1, clientX: 180, clientY: 240, isPrimary: true }),
  )
  window.dispatchEvent(
    pointerEvent('pointermove', { pointerId: 1, clientX: 180 + dx, clientY: 240 }),
  )
  window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, clientX: 180 + dx, clientY: 240 }))
}

function classTokens(element: Element): string[] {
  return (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
}

function navButton(iconClass: string): HTMLButtonElement {
  const button = dialogContent()?.querySelector(`.${iconClass}`)?.closest('button')
  if (!button) throw new Error(`${iconClass} button is missing`)
  return button
}

function scopedStyle(): string {
  const start = TRACK_CALENDAR_SOURCE.indexOf('<style scoped>')
  const end = TRACK_CALENDAR_SOURCE.indexOf('</style>', start)
  if (start === -1 || end === -1) throw new Error('TrackCalendarModal has no scoped style block')
  return TRACK_CALENDAR_SOURCE.slice(start, end)
}

function mediaBlock(query: string): string {
  const style = scopedStyle()
  const needle = `@media (${query})`
  const start = style.indexOf(needle)
  if (start === -1) throw new Error(`scoped style has no ${needle} block`)
  return braceBlock(style, start)
}

function ruleBlock(selector: string): string {
  const style = scopedStyle()
  const start = style.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`scoped style has no ${selector} block`)
  return braceBlock(style, start)
}

function braceBlock(style: string, start: number): string {
  const open = style.indexOf('{', start)
  let depth = 0
  for (let index = open; index < style.length; index += 1) {
    const char = style[index]
    if (char === '{') depth += 1
    if (char === '}') {
      depth -= 1
      if (depth === 0) return style.slice(open, index + 1)
    }
  }
  throw new Error('style block is unbalanced')
}

describe('TrackCalendarModal', () => {
  it('opens as a standard modal dialog with its title and no footer buttons', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const content = dialogContent()
    expect(content).not.toBeNull()
    expect(content?.querySelector('[data-slot="dialog-title"]')?.textContent).toContain(
      'Select date',
    )
    expect(content?.querySelector('footer')).toBeNull()
    expect(content?.querySelector('button[aria-expanded]')).toBeNull()
    expect(content?.querySelectorAll('button')).toHaveLength(2)
    expect(calendarDay('2026-11-10').hasAttribute('data-selected')).toBe(true)
  })

  it('preselects today when no date has been chosen yet', async () => {
    mountCalendar({ open: true, value: null })
    await flush()

    expect(calendarDay('2026-11-16').hasAttribute('data-selected')).toBe(true)
  })

  it('confirms today when its preselected day is tapped', async () => {
    const { confirms } = mountCalendar({ open: true, value: null })
    await flush()

    calendarDay('2026-11-16').click()
    await flush()

    expect(confirms).toEqual(['2026-11-16'])
    expect(dialogContent()).toBeNull()
  })

  it('confirms the selected day from the keyboard too', async () => {
    const { confirms } = mountCalendar({ open: true, value: null })
    await flush()

    calendarDay('2026-11-16').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    await flush()

    expect(confirms).toEqual(['2026-11-16'])
    expect(dialogContent()).toBeNull()
  })

  it('confirms a tapped day at once without a confirmation button', async () => {
    const { confirms } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    calendarDay('2026-11-05').click()
    await flush()

    expect(confirms).toEqual(['2026-11-05'])
    expect(dialogContent()).toBeNull()
  })

  it('makes days after today unavailable and ignores taps on them', async () => {
    const { confirms } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    expect(calendarDay('2026-11-16').hasAttribute('data-unavailable')).toBe(false)
    expect(calendarDay('2026-11-17').hasAttribute('data-unavailable')).toBe(true)

    calendarDay('2026-11-17').click()
    await flush()

    expect(confirms).toEqual([])
    expect(calendarDay('2026-11-10').hasAttribute('data-selected')).toBe(true)
    expect(dialogContent()).not.toBeNull()
  })

  it('closes on Escape and reports the cancel without confirming', async () => {
    const { open, cancels, confirms } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    dialogContent()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await flush()

    expect(cancels).toHaveLength(1)
    expect(confirms).toEqual([])
    expect(open.value).toBe(false)
    expect(dialogContent()).toBeNull()
  })

  it('resets the selection and month to the open value when reopened', async () => {
    const { open } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    navButton('i-ph-caret-left').click()
    await flush()
    await flush()
    expect(calendarHeadingText()).toContain('October 2026')
    dialogContent()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await flush()
    expect(dialogContent()).toBeNull()

    open.value = true
    await flush()

    expect(calendarHeadingText()).toContain('November 2026')
    expect(calendarDay('2026-11-10').hasAttribute('data-selected')).toBe(true)
  })

  it('closes when the blank area outside the card is tapped, without confirming', async () => {
    const { open, cancels, confirms } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    pressOutside()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(confirms).toEqual([])
    expect(open.value).toBe(false)
    expect(dialogContent()).toBeNull()
  })

  it('closes when the backdrop layer is clicked, without confirming', async () => {
    const { open, cancels, confirms } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const layer = document.querySelector<HTMLElement>('[data-slot="dialog-backdrop"]')
    if (!layer) throw new Error('dialog backdrop is missing')
    layer.click()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(confirms).toEqual([])
    expect(open.value).toBe(false)
    expect(dialogContent()).toBeNull()
  })

  it('gates the month navigation hover fill to fine pointers and adds pressed feedback', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    for (const iconClass of ['i-ph-caret-left', 'i-ph-caret-right']) {
      const tokens = classTokens(navButton(iconClass))
      expect(tokens).toContain('@hover:bg-surface-muted')
      expect(tokens).toContain('active:bg-surface-muted')
      expect(tokens).toContain('press-tint')
      expect(tokens).not.toContain('hover:bg-surface-muted')
    }
  })

  it('grows the selected day disc from a scaled circle and drops that motion when reduced motion is set', () => {
    const style = scopedStyle()
    expect(style).not.toContain('background-size')

    const day = ruleBlock('.track-calendar-day')
    expect(day).toContain('position: relative;')
    expect(day).toContain('isolation: isolate;')
    expect(day).not.toContain('scale')

    const disc = ruleBlock('.track-calendar-day::before')
    expect(disc).toContain("content: '';")
    expect(disc).toContain('width: calc(45 * var(--ui-unit));')
    expect(disc).toContain('height: calc(45 * var(--ui-unit));')
    expect(disc).toContain('margin: calc(-22.5 * var(--ui-unit)) 0 0 calc(-22.5 * var(--ui-unit));')
    expect(disc).toContain('border-radius: 50%;')
    expect(disc).toContain('background-color: var(--color-primary);')
    expect(disc).toContain('z-index: -1;')
    expect(disc).toContain('opacity: 0;')
    expect(disc).toContain('transform: scale(0.6);')
    expect(disc).toContain('transform 150ms var(--ease-out)')
    expect(disc).toContain('opacity 150ms var(--ease-out)')

    const selected = ruleBlock('.track-calendar-day[data-selected]::before')
    expect(selected).toContain('opacity: 1;')
    expect(selected).toContain('transform: scale(1);')

    const reduced = mediaBlock('prefers-reduced-motion: reduce')
    expect(reduced).toContain('transform: none;')
    expect(reduced).toContain('opacity 150ms')
    expect(reduced).not.toContain('transform 150ms')
  })

  it('keeps day labels on one line so narrow viewports do not wrap them', () => {
    const style = scopedStyle()
    expect(style).toContain('white-space: nowrap;')
    expect(style).toContain('font-size: calc(15.75 * var(--ui-unit));')
  })

  it('keeps the compact-height rules to the day cells and applies no sheet padding', () => {
    const compact = mediaBlock('max-height: 640px')
    expect(compact).not.toContain('track-calendar-sheet')
    expect(compact).not.toContain('padding-top')
    expect(compact).not.toContain('padding-bottom')
  })

  it('shrink-fits all six week rows in compact height without a scrollbar', () => {
    const compact = mediaBlock('max-height: 640px')
    expect(compact).toContain('height: calc(40.5 * var(--ui-unit));')
    expect(compact).toContain('width: calc(40.5 * var(--ui-unit));')
    expect(compact).toContain(
      'margin: calc(-20.25 * var(--ui-unit)) 0 0 calc(-20.25 * var(--ui-unit));',
    )
  })

  it('shows bare day numbers without a 日 suffix', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    expect(calendarDay('2026-11-10').textContent?.trim()).toBe('10')
    expect(calendarDay('2026-11-05').textContent?.trim()).toBe('5')
    expect(calendarHeadingText()).toContain('November 2026')
  })

  it('disables the next month at the current month and slides back a month on prev', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    expect(navButton('i-ph-caret-right').hasAttribute('data-disabled')).toBe(true)
    expect(navButton('i-ph-caret-left').hasAttribute('data-disabled')).toBe(false)

    const viewport = calendarViewport()
    const heading = viewport.querySelector('h2')
    expect(heading).not.toBeNull()

    navButton('i-ph-caret-left').click()
    await nextTick()

    expect(viewport.getAttribute('data-dir')).toBe('prev')
    expect(viewport.querySelector('h2')).toBe(heading)
    expect(viewport.querySelector('.cal-month-slide-enter-from')).not.toBeNull()
    expect(viewport.querySelector('.cal-month-slide-leave-active')).not.toBeNull()
    expect(viewport.querySelector('.cal-month-slide-leave-from')).not.toBeNull()
    const panels = viewport.querySelectorAll('.cal-panel')
    expect(panels).toHaveLength(2)
    const stage = viewport.querySelector('.cal-stage')
    expect(stage).not.toBeNull()
    for (const panel of panels) {
      expect(panel.parentElement).toBe(stage)
      expect(panel.querySelector('h2')).toBeNull()
      expect(panel.querySelector('button')).toBeNull()
    }

    await flush()
    await flush()

    expect(calendarHeadingText()).toContain('October 2026')
    expect(viewport.querySelector('h2')).toBe(heading)
    expect(hasCalendarDay('2026-10-05')).toBe(true)
    expect(calendarDay('2026-11-05').hasAttribute('data-outside')).toBe(true)
    expect(calendarViewport().querySelectorAll('.cal-panel')).toHaveLength(1)
  })

  it('renders one fixed nav row outside the sliding grid panel', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const viewport = calendarViewport()
    const headings = viewport.querySelectorAll('h2')
    expect(headings).toHaveLength(1)
    const navRow = headings[0].parentElement
    expect(navRow?.querySelectorAll('button')).toHaveLength(2)

    const panel = viewport.querySelector('.cal-panel')
    expect(panel).not.toBeNull()
    expect(panel?.querySelector('h2')).toBeNull()
    expect(panel?.querySelector('button')).toBeNull()
    expect(panel?.querySelector('table')).not.toBeNull()
  })

  it('keeps all seven day columns equal width whatever the weekday labels or locale', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const table = calendarViewport().querySelector('table')
    expect(table).not.toBeNull()
    expect(classTokens(table!).filter((token) => token.startsWith('table-'))).toEqual([
      'table-fixed',
    ])
    expect(table?.classList.contains('w-full')).toBe(true)
  })

  it('slides forward into a past month from the next button and keeps future months shut', async () => {
    mountCalendar({ open: true, value: null })
    await flush()

    navButton('i-ph-caret-left').click()
    await flush()
    await flush()
    expect(calendarHeadingText()).toContain('October 2026')
    expect(navButton('i-ph-caret-right').hasAttribute('data-disabled')).toBe(false)

    navButton('i-ph-caret-right').click()
    await flush()
    await flush()
    expect(calendarHeadingText()).toContain('November 2026')
    expect(navButton('i-ph-caret-right').hasAttribute('data-disabled')).toBe(true)

    navButton('i-ph-caret-right').click()
    await flush()
    await flush()
    expect(calendarHeadingText()).toContain('November 2026')
    expect(calendarViewport().getAttribute('data-dir')).toBe('next')
    expect(calendarDay('2026-11-16').hasAttribute('data-selected')).toBe(true)
  })

  it('follows a horizontal swipe and commits it to the neighbouring month', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const viewport = calendarViewport()
    viewport.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 1, clientX: 180, clientY: 240, isPrimary: true }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 228, clientY: 240 }))
    await nextTick()
    expect(viewport.classList.contains('cal-dragging')).toBe(true)
    expect(viewport.querySelector<HTMLElement>('.cal-panel')?.style.transform).toBe(
      'translateX(16.8px)',
    )
    expect(viewport.querySelector('.cal-panel')?.closest('.cal-stage')).not.toBeNull()
    expect(viewport.querySelector('h2')?.hasAttribute('style')).toBe(false)

    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, clientX: 228, clientY: 240 }))
    await flush()
    await flush()

    expect(calendarHeadingText()).toContain('October 2026')
    expect(hasCalendarDay('2026-10-05')).toBe(true)
    expect(calendarViewport().classList.contains('cal-dragging')).toBe(false)
  })

  it('snaps a short swipe back without leaving the current month', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    swipeViewport(-30)
    await flush()
    await flush()

    expect(calendarHeadingText()).toContain('November 2026')
    expect(hasCalendarDay('2026-11-05')).toBe(true)
    expect(calendarViewport().querySelectorAll('.cal-panel')).toHaveLength(1)
    expect(calendarViewport().querySelector<HTMLElement>('.cal-panel')?.style.transform).toBe('')
  })

  it('caps a left swipe at the current month because future days are unavailable', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    swipeViewport(-48)
    await flush()
    await flush()

    expect(calendarHeadingText()).toContain('November 2026')
    expect(hasCalendarDay('2026-11-05')).toBe(true)
    expect(calendarViewport().querySelectorAll('.cal-panel')).toHaveLength(1)
  })

  it('keeps plain day taps working after a swipe month change', async () => {
    const { confirms } = mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    swipeViewport(48)
    await flush()
    await flush()
    expect(calendarHeadingText()).toContain('October 2026')

    calendarDay('2026-10-20').click()
    await flush()

    expect(confirms).toEqual(['2026-10-20'])
    expect(dialogContent()).toBeNull()
  })

  it('keeps vertical drags out of the month swipe', async () => {
    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const viewport = calendarViewport()
    viewport.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 1, clientX: 180, clientY: 240, isPrimary: true }),
    )
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 180, clientY: 200 }))
    expect(viewport.classList.contains('cal-dragging')).toBe(false)

    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, clientX: 180, clientY: 100 }))
    await flush()
    await flush()

    expect(calendarHeadingText()).toContain('November 2026')
    expect(calendarViewport().querySelectorAll('.cal-panel')).toHaveLength(1)
  })

  it('slides months with a directional transform and fades instead under reduced motion', () => {
    const style = scopedStyle()
    expect(style).toContain('touch-action: pan-y;')
    expect(style).toContain('--cal-enter-from: 100%;')
    expect(style).toContain('--cal-leave-to: -100%;')
    expect(style).toContain("[data-dir='prev'] {")
    expect(style).toContain('--cal-enter-from: -100%;')
    expect(style).toContain('transition: transform 220ms var(--ease-out);')
    expect(style).toContain('translateX(var(--cal-enter-from));')
    expect(style).toContain('translateX(var(--cal-leave-to));')
    expect(style).not.toContain('transition: transform 220ms var(--ease-out), opacity')

    const reduced = mediaBlock('prefers-reduced-motion: reduce')
    expect(reduced).toContain('transition: opacity 160ms;')
    expect(reduced).toContain('transform: none;')
    expect(reduced).toContain('opacity: 0;')
    expect(reduced).toContain('.cal-month-slide-enter-from')
    expect(reduced).not.toContain('220ms')
  })

  it('meets the dialog pattern', async () => {
    const returnFocus = document.createElement('button')
    document.body.append(returnFocus)
    returnFocus.focus()

    mountCalendar({ open: true, value: '2026-11-10' })
    await flush()

    const content = dialogContent()
    if (!content) throw new Error('dialog content is missing')
    await checkPattern(content, 'dialog')
    returnFocus.remove()
  })
})
