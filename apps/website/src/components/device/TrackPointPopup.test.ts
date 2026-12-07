// @vitest-environment jsdom
import type { TrackMapPoint } from '~/utils/track'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import TrackPointPopup from './TrackPointPopup.vue'

type PopupProps = {
  point: TrackMapPoint
  index: number
  count: number
  address: string
  addressPending: boolean
}

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        modal: { close: 'Close' },
        device: {
          trackPointAt: 'Track point at {time}',
          previousPoint: 'Previous',
          nextPoint: 'Next',
          coordinates: 'Coordinates',
          accuracy: 'Accuracy',
          accuracyValue: '±{meters} m',
          accuracyUnknown: 'Not reported',
          coordinateSystem: 'Coordinate system',
        },
      },
    },
  })
}

const point: TrackMapPoint = {
  lng: 116.397,
  lat: 39.908,
  rawLng: 116.397,
  rawLat: 39.908,
  radius: 0,
  coordType: 0,
  time: '2026-11-16 08:35:12',
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountPopup(overrides: Partial<PopupProps>) {
  const props: PopupProps = {
    point,
    index: 0,
    count: 1,
    address: '',
    addressPending: false,
    ...overrides,
  }
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(TrackPointPopup, props) })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { host }
}

function addressLine(): HTMLElement {
  const line = document.querySelector<HTMLElement>('[aria-live="polite"]')
  if (!line) throw new Error('address line is missing')
  return line
}

describe('TrackPointPopup address line', () => {
  it('shows the skeleton, not coordinates, while the lookup is pending', async () => {
    mountPopup({ addressPending: true })
    await flush()

    const line = addressLine()
    expect(line.querySelector('[data-address-skeleton]')).not.toBeNull()
    expect(line.textContent?.trim()).not.toContain('116.39700')
    // The skeleton bars carry no text, so screen readers stay quiet while busy.
    expect(line.textContent?.trim()).toBe('')
  })

  it('announces the address once it is resolved', async () => {
    mountPopup({ address: '88 Century Avenue, Pudong', addressPending: false })
    await flush()

    const line = addressLine()
    expect(line.querySelector('[data-address-skeleton]')).toBeNull()
    expect(line.textContent?.trim()).toContain('88 Century Avenue')
  })

  it('falls back to the coordinates when the lookup failed', async () => {
    mountPopup({ address: '', addressPending: false })
    await flush()

    const line = addressLine()
    expect(line.querySelector('[data-address-skeleton]')).toBeNull()
    expect(line.textContent?.trim()).toContain('116.39700, 39.90800')
  })

  it('keeps the aria-live region busy only while pending', async () => {
    mountPopup({ addressPending: true })
    await flush()
    expect(addressLine().getAttribute('aria-busy')).toBe('true')
  })

  it('keeps the other rows untouched while pending', async () => {
    mountPopup({ addressPending: true })
    await flush()

    const panel = document.querySelector<HTMLElement>('[role="region"]')
    const labels = Array.from(panel?.querySelectorAll<HTMLElement>('dt') ?? []).map(
      (dt) => dt.textContent,
    )
    expect(labels).toEqual(['Coordinates', 'Accuracy', 'Coordinate system'])
  })
})
