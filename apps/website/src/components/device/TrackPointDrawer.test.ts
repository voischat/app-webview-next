// @vitest-environment jsdom
import type { TrackMapPoint } from '~/utils/track'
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
          trackPointCount: '{count} points',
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

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountDrawer(options: { points: TrackMapPoint[]; selectedIndex?: number | null }) {
  const open = shallowRef(false)
  const collapsed = shallowRef(false)
  const selections: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(TrackPointDrawer, {
        points: options.points,
        selectedIndex: options.selectedIndex ?? null,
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
  return { open, collapsed, selections }
}

/** The shared drawer's sheet while the list is open. */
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

    // The grabber never closes the list; the page's rail does.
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

    // Give the scroller and rows layout geometry before the watcher measures them.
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
