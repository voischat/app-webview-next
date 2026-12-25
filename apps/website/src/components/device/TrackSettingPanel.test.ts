// @vitest-environment jsdom
import { PiniaColada } from '@pinia/colada'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia } from 'pinia'
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { messages } from '~/i18n'
import { installJsdomStubs } from '~/test/jsdom'
import type { TrackFrequency } from '~/api/device'
import TrackSettingPanel from './TrackSettingPanel.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

installJsdomStubs()

const DEVICE_ID = 1848581
const OPTION_LABELS = [
  'Off',
  'Low-frequency reporting',
  'Medium-frequency reporting',
  'High-frequency reporting',
]
const NETWORK_ERROR = 'Could not reach the server. Check your connection and try again.'

let current: TrackFrequency = 'low'
let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  showToast.mockReset()
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  current = 'low'
})

function flush(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 30))
}

function mountPanel(deviceId: number | null = DEVICE_ID): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(TrackSettingPanel, { deviceId }) })
  app.use(createPinia())
  app.use(PiniaColada)
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages }))
  app.mount(host)
  active = { app, host }
  return host
}

function radioRows(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
}

function radio(label: string): HTMLButtonElement {
  const row = radioRows().find((element) => element.textContent?.trim() === label)
  if (!row) throw new Error(`${label} radio row is missing`)
  return row
}

function checkedLabels(): string[] {
  return radioRows()
    .filter((row) => row.getAttribute('aria-checked') === 'true')
    .map((row) => row.textContent?.trim() ?? '')
}

function retryButton(): HTMLButtonElement {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (element) => element.textContent?.trim() === 'Try again',
  )
  if (!button) throw new Error('retry button is missing')
  return button
}

describe('TrackSettingPanel', () => {
  it('renders the four frequency rows with the device mode checked', async () => {
    apiMocks.getDeviceTrackMode.mockResolvedValue('mid')
    mountPanel()
    await flush()
    await flush()

    expect(radioRows().map((row) => row.textContent?.trim())).toEqual(OPTION_LABELS)
    expect(checkedLabels()).toEqual(['Medium-frequency reporting'])
    expect(document.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe(
      'Track reporting settings',
    )
    expect(apiMocks.getDeviceTrackMode).toHaveBeenCalledWith(DEVICE_ID)
    expect(showToast).not.toHaveBeenCalled()
  })

  it('shows the loading skeleton before the mode arrives', async () => {
    apiMocks.getDeviceTrackMode.mockReturnValue(new Promise<TrackFrequency>(() => {}))
    mountPanel()
    await flush()
    await flush()

    expect(document.querySelector('[role="status"]')).not.toBeNull()
    expect(document.querySelector('[role="radiogroup"]')).toBeNull()
    expect(radioRows()).toHaveLength(0)
  })

  it('shows the query error and retries into the radiogroup', async () => {
    apiMocks.getDeviceTrackMode
      .mockRejectedValueOnce(new Error('mode boom'))
      .mockResolvedValueOnce('high')
    mountPanel()
    await flush()
    await flush()

    expect(document.querySelector('[role="radiogroup"]')).toBeNull()
    expect(document.querySelector('p.text-danger')?.textContent).toContain('mode boom')

    retryButton().click()
    await flush()
    await flush()

    expect(apiMocks.getDeviceTrackMode).toHaveBeenCalledTimes(2)
    expect(checkedLabels()).toEqual(['High-frequency reporting'])
  })

  it('reports an invalid device without querying', async () => {
    mountPanel(null)
    await flush()
    await flush()

    expect(document.querySelector('p.text-danger')?.textContent).toContain('The device is invalid.')
    expect(apiMocks.getDeviceTrackMode).not.toHaveBeenCalled()
  })

  it('saves the chosen frequency, toasts and refetches', async () => {
    apiMocks.getDeviceTrackMode.mockImplementation(() => Promise.resolve(current))
    let resolveSave: () => void = () => {}
    apiMocks.setDeviceTrackMode.mockImplementation(
      (_deviceId: number, mode: TrackFrequency) =>
        new Promise<void>((resolve) => {
          resolveSave = () => {
            current = mode
            resolve()
          }
        }),
    )
    mountPanel()
    await flush()
    await flush()
    expect(checkedLabels()).toEqual(['Low-frequency reporting'])

    radio('High-frequency reporting').click()
    await nextTick()

    const rows = radioRows()
    expect(rows.every((row) => row.disabled)).toBe(true)
    expect(checkedLabels()).toEqual(['High-frequency reporting'])
    expect(apiMocks.setDeviceTrackMode).toHaveBeenCalledWith(DEVICE_ID, 'high')

    resolveSave()
    await flush()
    await flush()

    expect(showToast).toHaveBeenCalledWith('Track reporting frequency updated.')
    expect(apiMocks.getDeviceTrackMode).toHaveBeenCalledTimes(2)
    expect(checkedLabels()).toEqual(['High-frequency reporting'])
    expect(radioRows().every((row) => row.disabled)).toBe(false)
  })

  it('reverts the choice and shows the network error when saving fails', async () => {
    apiMocks.getDeviceTrackMode.mockImplementation(() => Promise.resolve(current))
    apiMocks.setDeviceTrackMode.mockRejectedValue(new Error('save failed'))
    mountPanel()
    await flush()
    await flush()

    radio('High-frequency reporting').click()
    await flush()
    await flush()

    expect(checkedLabels()).toEqual(['Low-frequency reporting'])
    expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(NETWORK_ERROR)
    expect(showToast).not.toHaveBeenCalled()
  })

  it('ignores taps on the already checked row', async () => {
    apiMocks.getDeviceTrackMode.mockResolvedValue('low')
    mountPanel()
    await flush()
    await flush()

    radio('Low-frequency reporting').click()
    await flush()
    await flush()

    expect(apiMocks.setDeviceTrackMode).not.toHaveBeenCalled()
  })
})
