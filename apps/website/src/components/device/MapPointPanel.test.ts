// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, reactive, type VNode } from 'vue'
import { createI18n } from 'vue-i18n'
import { installJsdomStubs } from '~/test/jsdom'
import MapPointPanel from './MapPointPanel.vue'

installJsdomStubs()

type PanelProps = {
  tabs: { key: string; label: string }[]
  active: string
  title?: string
  address: string
  addressPending: boolean
  rows: { label: string; value: string }[]
  step?: { index: number; count: number } | null
}

const ROWS = [
  { label: 'Coordinates', value: '114.066800, 22.630500' },
  { label: 'Accuracy', value: '±12 m' },
  { label: 'Coordinate system', value: 'GCJ-02' },
]

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        modal: { close: 'Close' },
        device: {
          previousPoint: 'Previous',
          nextPoint: 'Next',
          coordinateTypes: 'Coordinate types',
        },
      },
    },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  vi.restoreAllMocks()
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountPanel(overrides: Partial<PanelProps>, slots?: { actions?: () => VNode }) {
  const props: PanelProps = {
    tabs: [{ key: 'point', label: 'Track point' }],
    active: 'point',
    address: '',
    addressPending: false,
    rows: ROWS,
    ...overrides,
  }
  const host = document.createElement('div')
  document.body.append(host)
  const select: string[] = []
  const emits = { select, previous: 0, next: 0, close: 0 }
  const app = createApp({
    render: () =>
      h(
        MapPointPanel,
        {
          ...props,
          onSelect: (key: string) => emits.select.push(key),
          onPrevious: () => emits.previous++,
          onNext: () => emits.next++,
          onClose: () => emits.close++,
        },
        slots,
      ),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { emits }
}

interface PanelState {
  tabs: { key: string; label: string }[]
  active: string
}

function mountReactive(initial: PanelState) {
  const state = reactive(initial)
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(MapPointPanel, {
        tabs: state.tabs,
        active: state.active,
        address: '',
        addressPending: false,
        rows: ROWS,
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { state, host }
}

function panelEl(): HTMLElement {
  const panel = document.querySelector<HTMLElement>('[role="region"]')
  if (!panel) throw new Error('panel is missing')
  return panel
}

function addressLine(): HTMLElement {
  const line = document.querySelector<HTMLElement>('[aria-live="polite"]')
  if (!line) throw new Error('address line is missing')
  return line
}

function buttonLabels(): string[] {
  return [...panelEl().querySelectorAll<HTMLButtonElement>('button')].map(
    (button) => button.textContent?.trim() ?? '',
  )
}

describe('MapPointPanel address line', () => {
  it('shows the skeleton, not the address, while the lookup is pending', async () => {
    mountPanel({ addressPending: true })
    await flush()

    const line = addressLine()
    expect(line.querySelector('[data-address-skeleton]')).not.toBeNull()
    expect(line.textContent?.trim()).toBe('')
    expect(line.getAttribute('aria-busy')).toBe('true')
  })

  it('reserves two address lines and uses static skeleton bars', async () => {
    mountPanel({ addressPending: true })
    await flush()

    const line = addressLine()
    for (const token of ['min-h-12', 'break-words', 'text-body', 'font-medium']) {
      expect(line.classList.contains(token), token).toBe(true)
    }
    const skeleton = line.querySelector<HTMLElement>('[data-address-skeleton]')
    expect(skeleton?.classList.contains('flex')).toBe(true)
    expect(skeleton?.classList.contains('flex-col')).toBe(true)
    expect(skeleton?.querySelectorAll('.animate-pulse')).toHaveLength(0)

    const lines = [...(skeleton?.children ?? [])].filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    )
    expect(lines).toHaveLength(2)
    for (const box of lines) {
      expect(box.classList.contains('min-h-6')).toBe(true)
      expect(box.classList.contains('flex')).toBe(true)
      expect(box.classList.contains('items-center')).toBe(true)
    }
    const bars = lines
      .map((box) => box.firstElementChild)
      .filter((bar): bar is HTMLElement => bar instanceof HTMLElement)
    expect(bars.map((bar) => bar.classList.contains('h-3.5'))).toEqual([true, true])
    expect(bars.map((bar) => bar.classList.contains('rounded-standard'))).toEqual([true, true])
    expect(bars.map((bar) => bar.classList.contains('bg-surface-muted'))).toEqual([true, true])
    expect(bars[0]?.classList.contains('w-[70%]')).toBe(true)
    expect(bars[1]?.classList.contains('w-[40%]')).toBe(true)
  })

  it('announces the address once it is resolved', async () => {
    mountPanel({ address: '88 Century Avenue, Pudong' })
    await flush()

    const line = addressLine()
    expect(line.querySelector('[data-address-skeleton]')).toBeNull()
    expect(line.textContent?.trim()).toContain('88 Century Avenue')
    expect(line.getAttribute('aria-busy')).toBe('false')
  })
})

describe('MapPointPanel body', () => {
  it('caps the panel content to a scrollable drawer body', async () => {
    mountPanel({})
    await flush()

    const body = panelEl().querySelector<HTMLElement>('.overflow-y-auto')
    expect(body).not.toBeNull()
    expect(body?.classList.contains('max-h-[70vh]')).toBe(true)
    expect(body?.classList.contains('overscroll-contain')).toBe(true)
    expect(body?.classList.contains('px-4')).toBe(true)
    expect(body?.classList.contains('pb-4')).toBe(false)
  })
})

describe('MapPointPanel rows', () => {
  it('renders the rows the page passes, in order', async () => {
    mountPanel({})
    await flush()

    const labels = [...panelEl().querySelectorAll('dt')].map((dt) => dt.textContent)
    expect(labels).toEqual(['Coordinates', 'Accuracy', 'Coordinate system'])
  })
})

describe('MapPointPanel title line', () => {
  it('omits the title line when there is no title or step', async () => {
    mountPanel({ title: '' })
    await flush()

    expect(addressLine().previousElementSibling).toBeNull()
  })

  it('shows the step counter in the title line when the title is empty', async () => {
    mountPanel({ title: '', step: { index: 0, count: 3 } })
    await flush()

    expect(addressLine().previousElementSibling?.textContent).toContain('1/3')
  })

  it('reserves two title lines and aligns the step counter digits', async () => {
    mountPanel({ title: 'Device location', step: { index: 0, count: 3 } })
    await flush()

    const titleLine = addressLine().previousElementSibling
    expect(titleLine?.classList.contains('min-h-8')).toBe(true)
    expect(titleLine?.classList.contains('min-h-6')).toBe(false)
    const counter = titleLine?.querySelector<HTMLElement>('.tabular-nums')
    expect(counter?.textContent).toContain('1/3')
  })

  it('shows the title above the address', async () => {
    mountPanel({ title: 'Device location' })
    await flush()

    expect(addressLine().previousElementSibling?.textContent).toContain('Device location')
  })
})

describe('MapPointPanel tabs', () => {
  it('labels the region with the active tab and shows no chip row for one tab', async () => {
    mountPanel({})
    await flush()

    expect(panelEl().getAttribute('aria-label')).toBe('Track point')
    expect(panelEl().querySelector('[role="tablist"]')).toBeNull()
  })

  it('shows every tab, marks the active one, and emits the tapped key', async () => {
    const { emits } = mountPanel({
      tabs: [
        { key: 'me', label: 'My location' },
        { key: 'device', label: 'Device location' },
      ],
      active: 'device',
    })
    await flush()

    const tabs = [...panelEl().querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['My location', 'Device location'])
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true'])
    expect(panelEl().getAttribute('aria-label')).toBe('Device location')

    tabs[0]?.click()
    expect(emits.select).toEqual(['me'])
  })

  it('wires the active tab to the tabpanel and roves the tabindex', async () => {
    mountPanel({
      tabs: [
        { key: 'me', label: 'My location' },
        { key: 'device', label: 'Device location' },
      ],
      active: 'device',
    })
    await flush()

    const tabs = [...panelEl().querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    const tabpanel = panelEl().querySelector<HTMLElement>('[role="tabpanel"]')
    expect(tabpanel).not.toBeNull()
    expect(tabs.map((tab) => tab.getAttribute('aria-controls'))).toEqual([
      tabpanel?.id,
      tabpanel?.id,
    ])
    expect(tabpanel?.getAttribute('aria-labelledby')).toBe(tabs[1]?.id)
    expect(tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['-1', '0'])
    expect(panelEl().querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe(
      'Coordinate types',
    )
  })

  it('moves the selection with the arrow keys and focuses the next tab', async () => {
    const { emits } = mountPanel({
      tabs: [
        { key: 'me', label: 'My location' },
        { key: 'device', label: 'Device location' },
      ],
      active: 'me',
    })
    await flush()

    const tabs = [...panelEl().querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await flush()

    expect(emits.select).toEqual(['device'])
    expect(document.activeElement?.id).toBe(tabs[1]?.id)
  })

  it('scrolls the tab strip only as far as the active tab needs', async () => {
    const { state } = mountReactive({
      tabs: [
        { key: 'me', label: 'My location' },
        { key: 'device', label: 'Device location' },
        { key: 'fence', label: 'Fence location' },
        { key: 'old', label: 'Fence location (old)' },
      ],
      active: 'fence',
    })

    const list = panelEl().querySelector<HTMLElement>('[role="tablist"]')
    if (!list) throw new Error('tablist is missing')
    const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    const geometry = [
      [0, 90],
      [94, 90],
      [188, 90],
      [282, 120],
    ] as const
    tabs.forEach((tab, index) => {
      Object.defineProperty(tab, 'offsetLeft', { value: geometry[index]?.[0], configurable: true })
      Object.defineProperty(tab, 'offsetWidth', { value: geometry[index]?.[1], configurable: true })
    })
    Object.defineProperty(list, 'clientWidth', { value: 343, configurable: true })
    let scrollLeft = 0
    Object.defineProperty(list, 'scrollLeft', {
      get: () => scrollLeft,
      set: (value: number) => {
        scrollLeft = value
      },
      configurable: true,
    })
    await flush()

    expect(list.scrollLeft).toBe(0)

    state.active = 'old'
    await flush()
    expect(list.scrollLeft).toBe(59)

    state.active = 'me'
    await flush()
    expect(list.scrollLeft).toBe(0)
  })
})

const THREE_TABS = [
  { key: 'me', label: 'My location' },
  { key: 'device', label: 'Device location' },
  { key: 'fence', label: 'Fence location' },
]

const CHIP_GEOMETRY = [
  [0, 90],
  [94, 90],
  [188, 45],
] as const

function tablistEl(): HTMLElement {
  const list = document.querySelector<HTMLElement>('[role="tablist"]')
  if (!list) throw new Error('tablist is missing')
  return list
}

function stubChipGeometry(geometry: ReadonlyArray<readonly [number, number]>): void {
  ;[...tablistEl().querySelectorAll<HTMLElement>('[role="tab"]')].forEach((chip, index) => {
    const box = geometry[index]
    Object.defineProperty(chip, 'offsetLeft', { value: box?.[0] ?? 0, configurable: true })
    Object.defineProperty(chip, 'offsetWidth', { value: box?.[1] ?? 0, configurable: true })
  })
}

function pillEl(): HTMLElement {
  const pill = tablistEl().querySelector<HTMLElement>('.map-point-tab-pill')
  if (!pill) throw new Error('tab pill is missing')
  return pill
}

function contentHost(): HTMLElement {
  const child = document.querySelector<HTMLElement>('[role="tabpanel"]')?.firstElementChild
  if (!(child instanceof HTMLElement)) throw new Error('tabpanel content is missing')
  return child
}

async function waitFor(predicate: () => boolean, budgetMs = 500): Promise<void> {
  const deadline = Date.now() + budgetMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('condition not met before the deadline')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

interface RecordedSlide {
  from?: string | number | CSSStyleValue | null
  to?: string | number | CSSStyleValue | null
  duration?: number | string | CSSNumericValue
  easing?: string | null
  fill?: FillMode | null
}

function spyAnimate(pill: HTMLElement): RecordedSlide[] {
  const slides: RecordedSlide[] = []
  Object.defineProperty(pill, 'animate', {
    configurable: true,
    value: (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      slides.push({
        from: keyframes[0]?.transform,
        to: keyframes[1]?.transform,
        duration: options.duration,
        easing: options.easing,
        fill: options.fill,
      })
      return { cancel() {}, onfinish: null }
    },
  })
  return slides
}

describe('MapPointPanel tab indicator pill', () => {
  it('sits on the active chip on mount without animating', async () => {
    mountReactive({ tabs: THREE_TABS, active: 'device' })
    stubChipGeometry(CHIP_GEOMETRY)
    const pill = pillEl()
    const slides = spyAnimate(pill)
    await flush()

    expect(pill.style.left).toBe('94px')
    expect(pill.style.width).toBe('90px')
    expect(slides).toHaveLength(0)
  })

  it('slides forward with a FLIP transform sized from the previous chip', async () => {
    const { state } = mountReactive({ tabs: THREE_TABS, active: 'device' })
    stubChipGeometry(CHIP_GEOMETRY)
    await flush()
    const pill = pillEl()
    const slides = spyAnimate(pill)

    state.active = 'fence'
    await flush()

    expect(slides).toHaveLength(1)
    expect(slides[0]?.from).toBe('translateX(-94px) scaleX(2)')
    expect(slides[0]?.to).toBe('translateX(0px) scaleX(1)')
    expect(slides[0]?.duration).toBe(200)
    expect(slides[0]?.easing).toBe('cubic-bezier(0.23, 1, 0.32, 1)')
    expect(slides[0]?.fill).toBe('both')
    expect(pill.style.left).toBe('188px')
    expect(pill.style.width).toBe('45px')
  })

  it('maps the previous chip in reverse when the selection moves back', async () => {
    const { state } = mountReactive({ tabs: THREE_TABS, active: 'fence' })
    stubChipGeometry(CHIP_GEOMETRY)
    await flush()
    const pill = pillEl()
    const slides = spyAnimate(pill)

    state.active = 'device'
    await flush()

    expect(pill.style.left).toBe('94px')
    expect(pill.style.width).toBe('90px')
    expect(slides).toHaveLength(1)
    expect(slides[0]?.from).toBe('translateX(94px) scaleX(0.5)')
  })

  it('snaps on the next move after the tab list rebuilds', async () => {
    const { state } = mountReactive({ tabs: THREE_TABS.slice(0, 2), active: 'device' })
    stubChipGeometry([
      [0, 90],
      [94, 90],
    ])
    await flush()
    const pill = pillEl()
    const slides = spyAnimate(pill)

    state.tabs = [...state.tabs, { key: 'fence', label: 'Fence location' }]
    await flush()
    expect(slides).toHaveLength(0)
    expect(pill.style.left).toBe('94px')

    state.active = 'me'
    await flush()
    expect(slides).toHaveLength(1)
    expect(slides[0]?.from).toBe('translateX(94px) scaleX(1)')
  })

  it('continues an interrupted slide from the pill in-flight position', async () => {
    const { state } = mountReactive({ tabs: THREE_TABS, active: 'me' })
    stubChipGeometry(CHIP_GEOMETRY)
    await flush()
    const pill = pillEl()
    const slides = spyAnimate(pill)

    state.active = 'device'
    await flush()
    expect(slides).toHaveLength(1)

    Object.defineProperty(pill, 'offsetLeft', { value: 94, configurable: true })
    Object.defineProperty(pill, 'offsetWidth', { value: 90, configurable: true })
    const realGetComputedStyle = window.getComputedStyle.bind(window)
    // SAFETY: only the pill's computed style is replaced; everything else delegates to jsdom.
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element) =>
      element === pill
        ? ({ transform: 'matrix(0.6, 0, 0, 1, -30, 0)' } as CSSStyleDeclaration)
        : realGetComputedStyle(element),
    )

    state.active = 'fence'
    await flush()

    expect(slides).toHaveLength(2)
    expect(slides[1]?.from).toBe('translateX(-124px) scaleX(1.2)')
  })

  it('snaps when reduced motion is requested and still lands on the chip', async () => {
    // SAFETY: the pill reads only matches from the media query list.
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const { state } = mountReactive({ tabs: THREE_TABS, active: 'me' })
    stubChipGeometry(CHIP_GEOMETRY)
    await flush()
    const pill = pillEl()
    const slides = spyAnimate(pill)

    state.active = 'device'
    await flush()

    expect(slides).toHaveLength(0)
    expect(pill.style.left).toBe('94px')
    expect(pill.style.width).toBe('90px')
  })
})

describe('MapPointPanel tab content transition', () => {
  it('enters forward from the travel direction and backward when returning', async () => {
    const { state } = mountReactive({ tabs: THREE_TABS, active: 'me' })
    await flush()

    state.active = 'device'
    await waitFor(() => contentHost().className.includes('tab-forward-enter-active'))
    expect(contentHost().className.includes('tab-backward-')).toBe(false)

    state.active = 'me'
    await waitFor(() => contentHost().className.includes('tab-backward-enter-active'))
    expect(contentHost().className.includes('tab-forward-')).toBe(false)
  })

  it('keeps the transition classes only while the swap runs', async () => {
    const { state } = mountReactive({ tabs: THREE_TABS, active: 'me' })
    await flush()

    state.active = 'device'
    await waitFor(() => contentHost().className.includes('tab-forward-enter-active'))
    await waitFor(() => contentHost().className === '', 2000)

    expect(contentHost().className).toBe('')
  })
})

describe('MapPointPanel stepping', () => {
  it('hides the previous/next row and the counter for a single point', async () => {
    mountPanel({ step: { index: 0, count: 1 } })
    await flush()

    expect(buttonLabels()).not.toContain('Previous')
    expect(buttonLabels()).not.toContain('Next')
    expect(panelEl().textContent).not.toContain('1/1')
  })

  it('shows the counter when the type has several points', async () => {
    mountPanel({ step: { index: 0, count: 3 } })
    await flush()

    expect(panelEl().textContent).toContain('1/3')
  })

  it('steps through a multi-point type and disables the ends', async () => {
    const { emits } = mountPanel({ step: { index: 0, count: 3 } })
    await flush()

    const buttons = [...panelEl().querySelectorAll<HTMLButtonElement>('button')]
    const previous = buttons.find((button) => button.textContent?.includes('Previous'))
    const next = buttons.find((button) => button.textContent?.includes('Next'))
    expect(previous?.disabled).toBe(true)
    expect(next?.disabled).toBe(false)

    next?.click()
    expect(emits.next).toBe(1)
  })

  it('gives the step buttons press feedback', async () => {
    mountPanel({ step: { index: 1, count: 3 } })
    await flush()

    const buttons = [...panelEl().querySelectorAll<HTMLButtonElement>('button')].filter(
      (button) => button.textContent?.includes('Previous') || button.textContent?.includes('Next'),
    )
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(button.classList.contains('press')).toBe(true)
      expect(button.classList.contains('transition-transform')).toBe(false)
      expect(button.classList.contains('motion-reduce:transition-none')).toBe(false)
    }
  })
})

describe('MapPointPanel actions', () => {
  it('renders no actions container without the slot', async () => {
    mountPanel({})
    await flush()

    expect(buttonLabels()).toEqual([''])
  })

  it('renders the actions slot when supplied', async () => {
    mountPanel({}, { actions: () => h('button', { type: 'button' }, 'Act') })
    await flush()

    expect(buttonLabels()).toContain('Act')
  })
})
