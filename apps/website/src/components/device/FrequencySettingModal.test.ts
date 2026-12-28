// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, type PropType } from 'vue'
import { createI18n } from 'vue-i18n'
import { messages } from '~/i18n'
import { installJsdomStubs } from '~/test/jsdom'
import {
  FENCE_ALERT_SETTING,
  TRACK_FREQUENCY_SETTING,
  type FrequencySettingConfig,
} from '~/utils/frequency-setting'
import FrequencySettingModal from './FrequencySettingModal.vue'

vi.mock('~/components/device/FrequencySettingPanel.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: {
        deviceId: { type: Number, default: null },
        // SAFETY: the modal declares config as a required FrequencySettingConfig prop.
        config: { type: Object as PropType<FrequencySettingConfig>, required: true },
      },
      setup(props) {
        return () =>
          h('div', {
            class: 'panel-stub',
            'data-device-id': String(props.deviceId),
            'data-aria-label-key': props.config.ariaLabelKey,
          })
      },
    }),
  }
})

installJsdomStubs()

const settings = [
  {
    name: 'track frequency config',
    config: TRACK_FREQUENCY_SETTING,
    title: 'Track reporting settings',
  },
  {
    name: 'fence reporting config',
    config: FENCE_ALERT_SETTING,
    title: 'Fence reporting settings',
  },
]

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function flush(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 30))
}

function mountModal(config: FrequencySettingConfig, deviceId: number | null = 1848581) {
  const cancels: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(FrequencySettingModal, {
        deviceId,
        config,
        onCancel: () => {
          cancels.push(1)
        },
      }),
  })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages }))
  app.mount(host)
  active = { app, host }
  return { cancels }
}

function dialogContent(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
}

function cancelButtons(): HTMLButtonElement[] {
  return [...(dialogContent()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].filter(
    (button) => button.textContent?.trim() === 'Cancel',
  )
}

describe('FrequencySettingModal', () => {
  for (const setting of settings) {
    describe(setting.name, () => {
      it('renders the config title and the panel with the passed device', async () => {
        mountModal(setting.config)
        await flush()

        expect(dialogContent()?.querySelector('[data-slot="dialog-title"]')?.textContent).toContain(
          setting.title,
        )
        expect(document.querySelector('.panel-stub')?.getAttribute('data-device-id')).toBe(
          '1848581',
        )
        expect(document.querySelector('.panel-stub')?.getAttribute('data-aria-label-key')).toBe(
          setting.config.ariaLabelKey,
        )
      })

      it('emits cancel from the single footer cancel button', async () => {
        const { cancels } = mountModal(setting.config)
        await flush()

        const cancel = cancelButtons()
        expect(cancel).toHaveLength(1)
        cancel[0]?.click()
        await flush()

        expect(cancels).toHaveLength(1)
      })

      it('emits cancel when the dialog is dismissed', async () => {
        const { cancels } = mountModal(setting.config)
        await flush()

        dialogContent()?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
        await flush()

        expect(cancels).toHaveLength(1)
      })
    })
  }
})
