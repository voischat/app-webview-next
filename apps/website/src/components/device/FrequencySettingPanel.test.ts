// @vitest-environment jsdom
import { PiniaColada } from '@pinia/colada'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia } from 'pinia'
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { messages } from '~/i18n'
import { installJsdomStubs } from '~/test/jsdom'
import type { Frequency } from '~/api/device'
import {
  FENCE_ALERT_SETTING,
  TRACK_FREQUENCY_SETTING,
  type FrequencySettingConfig,
} from '~/utils/frequency-setting'
import FrequencySettingPanel from './FrequencySettingPanel.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
  getDeviceFenceAlertMode: vi.fn(),
  setDeviceFenceAlertMode: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

installJsdomStubs()

const DEVICE_ID = 1848581
const NETWORK_ERROR = 'Could not reach the server. Check your connection and try again.'

const settings = [
  {
    name: 'track frequency setting',
    config: TRACK_FREQUENCY_SETTING,
    labels: [
      'Off',
      'Low-frequency reporting',
      'Medium-frequency reporting',
      'High-frequency reporting',
    ] as const,
    ariaLabel: 'Track reporting settings',
    updatedToast: 'Track reporting frequency updated.',
    load: apiMocks.getDeviceTrackMode,
    save: apiMocks.setDeviceTrackMode,
    otherLoad: apiMocks.getDeviceFenceAlertMode,
    otherSave: apiMocks.setDeviceFenceAlertMode,
  },
  {
    name: 'fence alert frequency setting',
    config: FENCE_ALERT_SETTING,
    labels: [
      'Off',
      'Low-frequency alerts',
      'Medium-frequency alerts',
      'High-frequency alerts (battery drain)',
    ] as const,
    ariaLabel: 'Fence reporting settings',
    updatedToast: 'Fence alert frequency updated.',
    load: apiMocks.getDeviceFenceAlertMode,
    save: apiMocks.setDeviceFenceAlertMode,
    otherLoad: apiMocks.getDeviceTrackMode,
    otherSave: apiMocks.setDeviceTrackMode,
  },
]

let current: Frequency = 'low'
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

function mountPanel(
  config: FrequencySettingConfig,
  deviceId: number | null = DEVICE_ID,
): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(FrequencySettingPanel, { deviceId, config }) })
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

describe('FrequencySettingPanel', () => {
  for (const setting of settings) {
    describe(setting.name, () => {
      it('renders the four frequency rows with the device mode checked', async () => {
        setting.load.mockResolvedValue('mid')
        mountPanel(setting.config)
        await flush()
        await flush()

        expect(radioRows().map((row) => row.textContent?.trim())).toEqual(setting.labels)
        expect(checkedLabels()).toEqual([setting.labels[2]])
        expect(document.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe(
          setting.ariaLabel,
        )
        expect(setting.load).toHaveBeenCalledWith(DEVICE_ID)
        expect(setting.otherLoad).not.toHaveBeenCalled()
        expect(setting.save).not.toHaveBeenCalled()
        expect(showToast).not.toHaveBeenCalled()
      })

      it('shows the loading skeleton before the mode arrives', async () => {
        setting.load.mockReturnValue(new Promise<Frequency>(() => {}))
        mountPanel(setting.config)
        await flush()
        await flush()

        expect(document.querySelector('[role="status"]')).not.toBeNull()
        expect(document.querySelector('[role="radiogroup"]')).toBeNull()
        expect(radioRows()).toHaveLength(0)
      })

      it('shows the query error and retries into the radiogroup', async () => {
        setting.load.mockRejectedValueOnce(new Error('mode boom')).mockResolvedValueOnce('high')
        mountPanel(setting.config)
        await flush()
        await flush()

        expect(document.querySelector('[role="radiogroup"]')).toBeNull()
        expect(document.querySelector('p.text-danger')?.textContent).toContain('mode boom')

        retryButton().click()
        await flush()
        await flush()

        expect(setting.load).toHaveBeenCalledTimes(2)
        expect(setting.load).toHaveBeenNthCalledWith(2, DEVICE_ID)
        expect(checkedLabels()).toEqual([setting.labels[3]])
        expect(setting.otherLoad).not.toHaveBeenCalled()
      })

      it('reports an invalid device without querying', async () => {
        mountPanel(setting.config, null)
        await flush()
        await flush()

        expect(document.querySelector('p.text-danger')?.textContent).toContain(
          'The device is invalid.',
        )
        expect(setting.load).not.toHaveBeenCalled()
        expect(setting.save).not.toHaveBeenCalled()
      })

      it('saves the chosen frequency, toasts and refetches', async () => {
        setting.load.mockImplementation(() => Promise.resolve(current))
        let resolveSave: () => void = () => {}
        setting.save.mockImplementation(
          (_deviceId: number, mode: Frequency) =>
            new Promise<void>((resolve) => {
              resolveSave = () => {
                current = mode
                resolve()
              }
            }),
        )
        mountPanel(setting.config)
        await flush()
        await flush()
        expect(checkedLabels()).toEqual([setting.labels[1]])

        radio(setting.labels[3]).click()
        await nextTick()

        const rows = radioRows()
        expect(rows.every((row) => row.disabled)).toBe(true)
        expect(checkedLabels()).toEqual([setting.labels[3]])
        expect(setting.save).toHaveBeenCalledWith(DEVICE_ID, 'high')
        expect(setting.otherSave).not.toHaveBeenCalled()

        resolveSave()
        await flush()
        await flush()

        expect(showToast).toHaveBeenCalledWith(setting.updatedToast)
        expect(setting.load).toHaveBeenCalledTimes(2)
        expect(checkedLabels()).toEqual([setting.labels[3]])
        expect(radioRows().every((row) => row.disabled)).toBe(false)
      })

      it('reverts the choice and shows the network error when saving fails', async () => {
        setting.load.mockImplementation(() => Promise.resolve(current))
        setting.save.mockRejectedValue(new Error('save failed'))
        mountPanel(setting.config)
        await flush()
        await flush()

        radio(setting.labels[3]).click()
        await flush()
        await flush()

        expect(checkedLabels()).toEqual([setting.labels[1]])
        expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(NETWORK_ERROR)
        expect(showToast).not.toHaveBeenCalled()
      })

      it('ignores taps on the already checked row', async () => {
        setting.load.mockResolvedValue('low')
        mountPanel(setting.config)
        await flush()
        await flush()

        radio(setting.labels[1]).click()
        await flush()
        await flush()

        expect(setting.save).not.toHaveBeenCalled()
        expect(setting.otherSave).not.toHaveBeenCalled()
      })
    })
  }
})
