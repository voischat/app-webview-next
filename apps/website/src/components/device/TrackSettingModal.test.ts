// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import { messages } from '~/i18n'
import { installJsdomStubs } from '~/test/jsdom'
import TrackSettingModal from './TrackSettingModal.vue'

vi.mock('~/components/device/FrequencySettingPanel.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: { deviceId: { type: Number, default: null } },
      setup(props) {
        return () => h('div', { class: 'panel-stub', 'data-device-id': String(props.deviceId) })
      },
    }),
  }
})

installJsdomStubs()

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function flush(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 30))
}

function mountModal(deviceId: number | null) {
  const cancels: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(TrackSettingModal, {
        deviceId,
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

describe('TrackSettingModal', () => {
  it('renders the settings title and the panel with the passed device', async () => {
    mountModal(1848581)
    await flush()

    expect(dialogContent()?.querySelector('[data-slot="dialog-title"]')?.textContent).toContain(
      'Track reporting settings',
    )
    expect(document.querySelector('.panel-stub')?.getAttribute('data-device-id')).toBe('1848581')
  })

  it('emits cancel from the single footer cancel button', async () => {
    const { cancels } = mountModal(1848581)
    await flush()

    const cancel = cancelButtons()
    expect(cancel).toHaveLength(1)
    cancel[0]?.click()
    await flush()

    expect(cancels).toHaveLength(1)
  })

  it('emits cancel when the dialog is dismissed', async () => {
    const { cancels } = mountModal(1848581)
    await flush()

    dialogContent()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await flush()

    expect(cancels).toHaveLength(1)
  })
})
