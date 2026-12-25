// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef, type App } from 'vue'
import VirtualList from './VirtualList.vue'

interface Row {
  id: string
  label: string
}

interface MountOptions {
  items: Row[]
  itemHeight?: number
  gap?: number
  overscan?: number
  threshold?: number
  as?: string
  itemAs?: string
  itemKey?: (item: Row, index: number) => string | number
  reveal?: boolean
}

interface MountedList {
  app: App
  host: HTMLElement
  items: ReturnType<typeof shallowRef<Row[]>>
}

const INITIAL_INNER_HEIGHT = window.innerHeight

let active: MountedList | null = null
let listDocumentTop = 0

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  vi.restoreAllMocks()
  vi.useRealTimers()
  window.scrollY = 0
  window.innerHeight = INITIAL_INNER_HEIGHT
  listDocumentTop = 0
})

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `row-${index}`,
    label: `Row ${index}`,
  }))
}

function mountList(options: MountOptions): MountedList {
  const items = shallowRef(options.items)
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(
        VirtualList,
        {
          items: items.value,
          itemHeight: options.itemHeight ?? 72,
          gap: options.gap ?? 0,
          overscan: options.overscan,
          threshold: options.threshold,
          itemKey: options.itemKey,
          reveal: options.reveal ?? true,
          as: options.as,
          itemAs: options.itemAs,
        },
        {
          default: (slot: { item: Row; index: number }) => [
            h('span', { 'data-index': slot.index }, slot.item.label),
          ],
        },
      ),
  })
  app.mount(host)
  active = { app, host, items }
  return active
}

function stubLayout(innerHeight: number, documentTop = 0): void {
  listDocumentTop = documentTop
  window.innerHeight = innerHeight
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, listDocumentTop - window.scrollY, 0, 0),
  )
}

function listRoot(host: HTMLElement): HTMLElement {
  const root = host.firstElementChild
  if (!(root instanceof HTMLElement)) throw new Error('virtual list root is missing')
  return root
}

function childElements(root: HTMLElement): HTMLElement[] {
  return [...root.children].filter((child): child is HTMLElement => child instanceof HTMLElement)
}

function itemWrappers(root: HTMLElement): HTMLElement[] {
  return childElements(root).filter((child) => child.getAttribute('aria-hidden') !== 'true')
}

function spacers(root: HTMLElement): HTMLElement[] {
  return childElements(root).filter((child) => child.getAttribute('aria-hidden') === 'true')
}

function totalHeight(root: HTMLElement): number {
  let total = 0
  for (const child of childElements(root)) {
    total += Number.parseFloat(child.style.height || '0')
    total += Number.parseFloat(child.style.marginBottom || '0')
  }
  return total
}

describe('VirtualList', () => {
  it('renders every item at or below the threshold without spacers', async () => {
    const items = makeRows(60)
    const mounted = mountList({ items, gap: 13.5, reveal: false })
    await nextTick()

    const root = listRoot(mounted.host)
    const wrappers = itemWrappers(root)
    expect(wrappers).toHaveLength(60)
    expect(spacers(root)).toHaveLength(0)
    expect(wrappers[0]?.textContent).toBe('Row 0')
    expect(wrappers[59]?.textContent).toBe('Row 59')
    expect(wrappers[0]?.style.height).toBe('72px')
    expect(wrappers[0]?.style.marginBottom).toBe('13.5px')
    expect(wrappers[59]?.style.marginBottom).toBe('')
    expect(totalHeight(root)).toBe(60 * 72 + 59 * 13.5)
  })

  it('renders a bounded window with exact spacer heights for a 500-item list', async () => {
    stubLayout(800)
    const mounted = mountList({ items: makeRows(500), itemHeight: 72, reveal: false })
    await nextTick()

    const root = listRoot(mounted.host)
    const wrappers = itemWrappers(root)
    expect(wrappers).toHaveLength(16)
    expect(wrappers[0]?.textContent).toBe('Row 0')
    expect(wrappers[15]?.textContent).toBe('Row 15')
    expect(wrappers[0]?.style.height).toBe('72px')
    expect(spacers(root)).toHaveLength(1)
    expect(spacers(root)[0]?.getAttribute('aria-hidden')).toBe('true')
    expect(spacers(root)[0]?.style.height).toBe(`${(500 - 16) * 72}px`)
    expect(totalHeight(root)).toBe(500 * 72)
  })

  it('shifts the rendered window when the window scrolls', async () => {
    stubLayout(800)
    const mounted = mountList({ items: makeRows(500), itemHeight: 72, reveal: false })
    await nextTick()
    const root = listRoot(mounted.host)
    expect(itemWrappers(root)[0]?.textContent).toBe('Row 0')

    window.scrollY = 3600
    window.dispatchEvent(new Event('scroll'))
    await nextTick()

    const wrappers = itemWrappers(root)
    expect(wrappers).toHaveLength(20)
    expect(wrappers[0]?.textContent).toBe('Row 46')
    expect(wrappers[19]?.textContent).toBe('Row 65')
    const [topSpacer, bottomSpacer] = spacers(root)
    expect(topSpacer?.style.height).toBe(`${46 * 72}px`)
    expect(bottomSpacer?.style.height).toBe(`${(500 - 66) * 72}px`)
    expect(totalHeight(root)).toBe(500 * 72)
  })

  it('measures the list offset in the document and recomputes on resize', async () => {
    stubLayout(800, 400)
    const mounted = mountList({ items: makeRows(500), itemHeight: 72, reveal: false })
    await nextTick()
    const root = listRoot(mounted.host)
    expect(itemWrappers(root)).toHaveLength(10)
    expect(itemWrappers(root)[0]?.textContent).toBe('Row 0')
    expect(totalHeight(root)).toBe(500 * 72)

    window.innerHeight = 1600
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(itemWrappers(root)).toHaveLength(21)
    expect(totalHeight(root)).toBe(500 * 72)
  })

  it('applies the gap between rows while preserving spacer math', async () => {
    stubLayout(800)
    const mounted = mountList({
      items: makeRows(100),
      itemHeight: 67.5,
      gap: 13.5,
      reveal: false,
    })
    await nextTick()

    const root = listRoot(mounted.host)
    const wrappers = itemWrappers(root)
    expect(wrappers).toHaveLength(14)
    for (const wrapper of wrappers) {
      expect(wrapper.style.height).toBe('67.5px')
      expect(wrapper.style.marginBottom).toBe('13.5px')
    }
    expect(spacers(root)).toHaveLength(1)
    expect(spacers(root)[0]?.style.height).toBe(`${(100 - 14) * 81 - 13.5}px`)
    expect(totalHeight(root)).toBe(100 * 67.5 + 99 * 13.5)
  })

  it('renders the requested root and item tags with hidden spacers', async () => {
    stubLayout(800)
    const mounted = mountList({
      items: makeRows(100),
      itemHeight: 72,
      as: 'ul',
      itemAs: 'li',
      reveal: false,
    })
    await nextTick()

    const root = listRoot(mounted.host)
    expect(root.tagName).toBe('UL')
    expect(itemWrappers(root).every((wrapper) => wrapper.tagName === 'LI')).toBe(true)
    expect(spacers(root).every((spacer) => spacer.tagName === 'LI')).toBe(true)
  })

  it('toggles list-reveal with staggered delays while revealing', async () => {
    vi.useFakeTimers()
    const mounted = mountList({ items: makeRows(12), itemHeight: 72 })
    await nextTick()

    const root = listRoot(mounted.host)
    expect(root.classList.contains('list-reveal')).toBe(true)
    const wrappers = itemWrappers(root)
    expect(wrappers[0]?.style.getPropertyValue('--reveal-delay')).toBe('0ms')
    expect(wrappers[1]?.style.getPropertyValue('--reveal-delay')).toBe('24ms')
    expect(wrappers[10]?.style.getPropertyValue('--reveal-delay')).toBe('240ms')
    expect(wrappers[11]?.style.getPropertyValue('--reveal-delay')).toBe('240ms')

    vi.advanceTimersByTime(600)
    await nextTick()
    expect(root.classList.contains('list-reveal')).toBe(false)

    mounted.items.value = []
    await nextTick()
    mounted.items.value = makeRows(2)
    await nextTick()
    expect(root.classList.contains('list-reveal')).toBe(true)
    expect(itemWrappers(root)).toHaveLength(2)
  })

  it('recomputes the window when items change after filtering', async () => {
    stubLayout(800)
    const mounted = mountList({ items: makeRows(500), itemHeight: 72, reveal: false })
    await nextTick()
    const root = listRoot(mounted.host)
    expect(itemWrappers(root)).toHaveLength(16)

    mounted.items.value = makeRows(12)
    await nextTick()
    await nextTick()
    expect(itemWrappers(root)).toHaveLength(12)
    expect(spacers(root)).toHaveLength(0)

    mounted.items.value = makeRows(500)
    await nextTick()
    await nextTick()
    expect(itemWrappers(root)).toHaveLength(16)
    expect(spacers(root)).toHaveLength(1)
  })

  it('keys rendered rows by itemKey when the list reorders', async () => {
    stubLayout(800)
    const items = makeRows(70)
    const mounted = mountList({
      items,
      itemHeight: 72,
      itemKey: (item) => item.id,
      reveal: false,
    })
    await nextTick()

    const root = listRoot(mounted.host)
    const first = itemWrappers(root)[0]
    if (!first) throw new Error('first row is missing')
    expect(first.textContent).toBe('Row 0')

    mounted.items.value = [items[1], items[0], ...items.slice(2)]
    await nextTick()

    const reordered = itemWrappers(root)
    expect(reordered[0]?.textContent).toBe('Row 1')
    expect(reordered[1]).toBe(first)
    expect(reordered[1]?.textContent).toBe('Row 0')
  })
})
