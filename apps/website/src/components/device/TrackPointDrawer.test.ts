// @vitest-environment jsdom
import type { TrackMapPoint } from '~/utils/geo/track'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import TrackPointDrawer from './TrackPointDrawer.vue'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        modal: { close: 'Close' },
        device: {
          trackPoints: 'Track points',
          trackPointCount: '{count} point | {count} points',
          trackPointListDescription: 'Every recorded point for the day, oldest first.',
          noTrackForDate: 'No track records',
        },
      },
    },
  })
}

const points: TrackMapPoint[] = [
  {
    lng: 116.397,
    lat: 39.908,
    rawLng: 116.397,
    rawLat: 39.908,
    radius: 0,
    coordType: 0,
    time: '2026-11-16 08:35:12',
  },
  {
    lng: 116.4,
    lat: 39.91,
    rawLng: 116.4,
    rawLat: 39.91,
    radius: 0,
    coordType: 0,
    time: '2026-11-16 09:12:45',
  },
]

const ROW_HEIGHT = 63
const LARGE_COUNT = 500
const REFERENCE_WIDTH = 375
const originalInnerWidth = window.innerWidth

function manyPoints(count: number): TrackMapPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    lng: 116.3 + index / 100_000,
    lat: 39.9 + index / 100_000,
    rawLng: 116.3 + index / 100_000,
    rawLat: 39.9 + index / 100_000,
    radius: 0,
    coordType: 0,
    time: `2026-11-16 ${String(Math.floor(index / 3600)).padStart(2, '0')}:${String(
      Math.floor(index / 60) % 60,
    ).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}`,
  }))
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  window.innerWidth = originalInnerWidth
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountDrawer(options: {
  points: TrackMapPoint[]
  selectedIndex?: number | null
  viewportWidth?: number
}) {
  window.innerWidth = options.viewportWidth ?? REFERENCE_WIDTH
  const open = shallowRef(false)
  const collapsed = shallowRef(false)
  const selectedIndex = shallowRef<number | null>(options.selectedIndex ?? null)
  const selections: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(TrackPointDrawer, {
        points: options.points,
        selectedIndex: selectedIndex.value,
        dateLabel: '2026-11-16',
        open: open.value,
        'onUpdate:open': (value: boolean) => {
          open.value = value
        },
        collapsed: collapsed.value,
        'onUpdate:collapsed': (value: boolean) => {
          collapsed.value = value
        },
        onSelect: (index: number) => {
          selections.push(index)
        },
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { open, collapsed, selectedIndex, selections }
}

function sheet(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="region"][aria-label="Track points"]')
}

function trackRows(): HTMLButtonElement[] {
  const content = sheet()
  if (!content) return []
  return Array.from(content.querySelectorAll<HTMLButtonElement>('[data-track-row]'))
}

async function openDrawer(open: { value: boolean }): Promise<void> {
  open.value = true
  await flush()
}

describe('TrackPointDrawer', () => {
  it('renders every point with its time and formatted coordinates', async () => {
    const { open } = mountDrawer({ points })

    await openDrawer(open)

    const content = sheet()
    expect(content).not.toBeNull()
    expect(content?.querySelector('h2')?.textContent).toContain('Track points')
    expect(content?.textContent).toContain('2026-11-16 · 2 points')

    const rows = trackRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]?.textContent).toContain('08:35:12')
    expect(rows[0]?.textContent).toContain('116.39700, 39.90800')
    expect(rows[1]?.textContent).toContain('09:12:45')
    expect(rows[1]?.textContent).toContain('116.40000, 39.91000')
  })

  it('marks only the selected row as current', async () => {
    const { open } = mountDrawer({ points, selectedIndex: 1 })

    await openDrawer(open)

    const rows = trackRows()
    expect(rows[0]?.getAttribute('aria-current')).toBeNull()
    expect(rows[1]?.getAttribute('aria-current')).toBe('true')
  })

  it('emits select with the pressed row index', async () => {
    const { open, selections } = mountDrawer({ points })

    await openDrawer(open)
    trackRows()[1]?.click()
    await nextTick()

    expect(selections).toEqual([1])
  })

  it('shows the empty state when the day has no points', async () => {
    const { open } = mountDrawer({ points: [] })

    await openDrawer(open)

    expect(trackRows()).toHaveLength(0)
    const status = sheet()?.querySelector('[role="status"]')
    expect(status?.textContent).toContain('No track records')
  })

  it('folds to its strip from the grabber and carries no close icon', async () => {
    const { open, collapsed } = mountDrawer({ points })
    await openDrawer(open)

    const grabber = sheet()?.querySelector<HTMLButtonElement>('button[aria-expanded]')
    expect(grabber).not.toBeNull()
    expect(sheet()?.querySelector('.i-ph-x')).toBeNull()
    grabber?.click()
    await flush()

    expect(collapsed.value).toBe(true)
    expect(open.value).toBe(true)
    expect(sheet()?.classList.contains('base-drawer-collapsed')).toBe(true)
  })

  it('leaves the map when the page closes it', async () => {
    const { open } = mountDrawer({ points })
    await openDrawer(open)

    open.value = false
    await new Promise((resolve) => setTimeout(resolve, 80))

    expect(sheet()).toBeNull()
  })

  it('centres the selected row inside the list scroller without scrolling ancestors', async () => {
    let ancestorScrollIntoView = 0
    Element.prototype.scrollIntoView = () => {
      ancestorScrollIntoView += 1
    }
    const { open } = mountDrawer({ points, selectedIndex: 1 })

    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const rows = trackRows()
    expect(scroller).not.toBeNull()
    expect(rows).toHaveLength(2)
    Object.defineProperty(scroller!, 'clientHeight', { value: 100, configurable: true })
    Object.defineProperty(rows[0]!, 'offsetTop', { value: 0, configurable: true })
    Object.defineProperty(rows[0]!, 'offsetHeight', { value: 56, configurable: true })
    Object.defineProperty(rows[1]!, 'offsetTop', { value: 220, configurable: true })
    Object.defineProperty(rows[1]!, 'offsetHeight', { value: 56, configurable: true })
    await flush()

    expect(scroller?.scrollTop).toBe(198)
    expect(ancestorScrollIntoView).toBe(0)
  })

  it('centres the last row inside the list scroller when nothing is selected', async () => {
    const { open } = mountDrawer({ points })

    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const rows = trackRows()
    Object.defineProperty(scroller!, 'clientHeight', { value: 100, configurable: true })
    Object.defineProperty(rows[1]!, 'offsetTop', { value: 300, configurable: true })
    Object.defineProperty(rows[1]!, 'offsetHeight', { value: 56, configurable: true })
    await flush()

    expect(scroller?.scrollTop).toBe(278)
  })
})

describe('TrackPointDrawer large lists', () => {
  it('renders a bounded window and still centres a selected row beyond the page size', async () => {
    const selectedIndex = 250
    const { open } = mountDrawer({ points: manyPoints(LARGE_COUNT), selectedIndex })

    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const selected = sheet()?.querySelector<HTMLElement>(`[data-track-index="${selectedIndex}"]`)
    expect(scroller).not.toBeNull()
    expect(selected).not.toBeNull()
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(selected!, 'offsetTop', {
      value: selectedIndex * ROW_HEIGHT,
      configurable: true,
    })
    Object.defineProperty(selected!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    const rows = trackRows()
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThanOrEqual(80)
    expect(rows.length).toBeLessThan(LARGE_COUNT)
    expect(rows[0]?.getAttribute('data-track-index')).toBe('228')
    const current = sheet()?.querySelector<HTMLElement>(`[data-track-index="${selectedIndex}"]`)
    expect(current?.getAttribute('aria-current')).toBe('true')
    expect(scroller?.scrollTop).toBe(selectedIndex * ROW_HEIGHT - (300 - ROW_HEIGHT) / 2)

    const topSpacer = sheet()?.querySelector<HTMLElement>('[data-track-spacer="top"]')
    const bottomSpacer = sheet()?.querySelector<HTMLElement>('[data-track-spacer="bottom"]')
    expect(topSpacer?.style.height).toBe(`${228 * ROW_HEIGHT}px`)
    expect(bottomSpacer?.style.height).toBe(`${(LARGE_COUNT - 308) * ROW_HEIGHT}px`)
  })

  it('scales the spacers and window math at a 414px viewport', async () => {
    const scale = 414 / 375
    const row = ROW_HEIGHT * scale
    const selectedIndex = 250
    const { open } = mountDrawer({
      points: manyPoints(LARGE_COUNT),
      selectedIndex,
      viewportWidth: 414,
    })

    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const selected = sheet()?.querySelector<HTMLElement>(`[data-track-index="${selectedIndex}"]`)
    expect(scroller).not.toBeNull()
    expect(selected).not.toBeNull()
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(selected!, 'offsetTop', {
      value: selectedIndex * row,
      configurable: true,
    })
    Object.defineProperty(selected!, 'offsetHeight', { value: row, configurable: true })
    await flush()

    const spacerHeight = (position: string): number => {
      const spacer = sheet()?.querySelector<HTMLElement>(`[data-track-spacer="${position}"]`)
      if (!spacer) throw new Error(`${position} spacer is missing`)
      return Number.parseFloat(spacer.style.height)
    }
    expect(spacerHeight('top')).toBeCloseTo(228 * row, 1)
    expect(spacerHeight('bottom')).toBeCloseTo((LARGE_COUNT - 308) * row, 1)

    scroller!.scrollTop = 450 * row
    scroller!.dispatchEvent(new Event('scroll'))
    await nextTick()

    expect(spacerHeight('top')).toBeCloseTo(420 * row, 1)
    expect(sheet()?.querySelector('[data-track-spacer="bottom"]')).toBeNull()
  })

  it('moves the rendered window when the list scrolls', async () => {
    const { open } = mountDrawer({ points: manyPoints(LARGE_COUNT), selectedIndex: 250 })
    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const selected = sheet()?.querySelector<HTMLElement>('[data-track-index="250"]')
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(selected!, 'offsetTop', {
      value: 250 * ROW_HEIGHT,
      configurable: true,
    })
    Object.defineProperty(selected!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    scroller!.scrollTop = 450 * ROW_HEIGHT
    scroller!.dispatchEvent(new Event('scroll'))
    await nextTick()

    const rows = trackRows()
    expect(rows).toHaveLength(80)
    expect(rows[0]?.getAttribute('data-track-index')).toBe('420')
    expect(rows[rows.length - 1]?.getAttribute('data-track-index')).toBe('499')
    expect(sheet()?.querySelector('[data-track-index="250"]')).toBeNull()
    expect(sheet()?.querySelector('[data-track-spacer="bottom"]')).toBeNull()
    expect(sheet()?.querySelector<HTMLElement>('[data-track-spacer="top"]')?.style.height).toBe(
      `${420 * ROW_HEIGHT}px`,
    )
  })

  it('renders the end of the list and chooses the last row when nothing is selected', async () => {
    const lastIndex = LARGE_COUNT - 1
    const { open } = mountDrawer({ points: manyPoints(LARGE_COUNT) })

    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const last = sheet()?.querySelector<HTMLElement>(`[data-track-index="${lastIndex}"]`)
    expect(last).not.toBeNull()
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(last!, 'offsetTop', {
      value: lastIndex * ROW_HEIGHT,
      configurable: true,
    })
    Object.defineProperty(last!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    expect(last?.getAttribute('aria-current')).toBeNull()
    expect(scroller?.scrollTop).toBe(lastIndex * ROW_HEIGHT - (300 - ROW_HEIGHT) / 2)
    expect(sheet()?.querySelector('[data-track-index="250"]')).toBeNull()
  })

  it('staggers the reveal from the top of the visible window when opened', async () => {
    const { open } = mountDrawer({ points: manyPoints(LARGE_COUNT), selectedIndex: 250 })
    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const selected = sheet()?.querySelector<HTMLElement>('[data-track-index="250"]')
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(selected!, 'offsetTop', {
      value: 250 * ROW_HEIGHT,
      configurable: true,
    })
    Object.defineProperty(selected!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    const list = sheet()?.querySelector<HTMLElement>('ul')
    expect(list?.classList.contains('list-reveal')).toBe(true)
    const items = Array.from(list?.children ?? []).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child.getAttribute('aria-hidden') !== 'true',
    )
    expect(items).toHaveLength(80)
    expect(items[0]?.querySelector('[data-track-index]')?.getAttribute('data-track-index')).toBe(
      '228',
    )
    expect(items[0]?.style.getPropertyValue('--reveal-delay')).toBe('0ms')
    expect(items[1]?.style.getPropertyValue('--reveal-delay')).toBe('24ms')
    expect(items[79]?.style.getPropertyValue('--reveal-delay')).toBe('240ms')
  })

  it('shifts the window and centres the row when the selection moves outside it while open', async () => {
    const nextIndex = 480
    const { open, selectedIndex } = mountDrawer({
      points: manyPoints(LARGE_COUNT),
      selectedIndex: 250,
    })
    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const initial = sheet()?.querySelector<HTMLElement>('[data-track-index="250"]')
    expect(scroller).not.toBeNull()
    expect(initial).not.toBeNull()
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(initial!, 'offsetTop', { value: 250 * ROW_HEIGHT, configurable: true })
    Object.defineProperty(initial!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    selectedIndex.value = nextIndex
    await nextTick()
    const target = sheet()?.querySelector<HTMLElement>(`[data-track-index="${nextIndex}"]`)
    expect(target).not.toBeNull()
    Object.defineProperty(target!, 'offsetTop', {
      value: nextIndex * ROW_HEIGHT,
      configurable: true,
    })
    Object.defineProperty(target!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    const rows = trackRows()
    expect(rows[0]?.getAttribute('data-track-index')).toBe('420')
    expect(target?.getAttribute('aria-current')).toBe('true')
    expect(scroller?.scrollTop).toBe(nextIndex * ROW_HEIGHT - (300 - ROW_HEIGHT) / 2)
    expect(sheet()?.querySelector<HTMLElement>('[data-track-spacer="top"]')?.style.height).toBe(
      `${420 * ROW_HEIGHT}px`,
    )
  })

  it('keeps the scroll position when the selection moves to a row already in view', async () => {
    const nextIndex = 251
    const { open, selectedIndex } = mountDrawer({
      points: manyPoints(LARGE_COUNT),
      selectedIndex: 250,
    })
    open.value = true
    await nextTick()
    const scroller = sheet()?.querySelector<HTMLElement>('.overflow-y-auto')
    const initial = sheet()?.querySelector<HTMLElement>('[data-track-index="250"]')
    const next = sheet()?.querySelector<HTMLElement>(`[data-track-index="${nextIndex}"]`)
    expect(scroller).not.toBeNull()
    expect(initial).not.toBeNull()
    expect(next).not.toBeNull()
    Object.defineProperty(scroller!, 'clientHeight', { value: 300, configurable: true })
    Object.defineProperty(initial!, 'offsetTop', { value: 250 * ROW_HEIGHT, configurable: true })
    Object.defineProperty(initial!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    Object.defineProperty(next!, 'offsetTop', {
      value: nextIndex * ROW_HEIGHT,
      configurable: true,
    })
    Object.defineProperty(next!, 'offsetHeight', { value: ROW_HEIGHT, configurable: true })
    await flush()

    const before = scroller!.scrollTop
    selectedIndex.value = nextIndex
    await flush()

    expect(scroller?.scrollTop).toBe(before)
    expect(next?.getAttribute('aria-current')).toBe('true')
  })
})

describe('TrackPointDrawer count label', () => {
  it('uses the singular form for one point', async () => {
    const { open } = mountDrawer({ points: points.slice(0, 1) })

    await openDrawer(open)

    expect(sheet()?.textContent).toContain('2026-11-16 · 1 point')
  })

  it('groups thousands and uses the plural form', async () => {
    const { open } = mountDrawer({ points: manyPoints(1234) })

    await openDrawer(open)

    expect(sheet()?.textContent).toContain('2026-11-16 · 1,234 points')
    expect(trackRows().length).toBeLessThan(1234)
  })
})
