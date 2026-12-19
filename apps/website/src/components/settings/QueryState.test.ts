// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import { AppBridgeError } from '~/bridge/errors'
import QueryState from './QueryState.vue'

type Status = 'pending' | 'error' | 'success'

type Cell = {
  status: Status
  optional: boolean
  empty: boolean
  shows: 'loading' | 'error' | 'empty' | 'content'
}

const cells: Cell[] = (['pending', 'error', 'success'] as const).flatMap((status) =>
  [false, true].flatMap((optional) =>
    [false, true].map((empty) => ({
      status,
      optional,
      empty,
      shows:
        !optional && status === 'pending'
          ? 'loading'
          : !optional && status === 'error'
            ? 'error'
            : empty
              ? 'empty'
              : 'content',
    })),
  ),
)

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mountState(
  props: { status: Status; optional: boolean; empty: boolean },
  onRetry: () => void = () => {},
  error: Error = new Error('Boom'),
): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(
        QueryState,
        {
          ...props,
          emptyText: 'Nothing here',
          error,
          onRetry,
        },
        { default: () => h('p', 'Content') },
      ),
  })
  app.use(
    createI18n({
      legacy: false,
      locale: 'en',
      messages: {
        en: {
          translation: { loading: 'Loading…', retry: 'Try again' },
          modal: { close: 'Close' },
        },
      },
    }),
  )
  app.mount(host)
  active = { app, host }
  return host
}

describe('QueryState state table', () => {
  it.each(cells)(
    'status=$status optional=$optional empty=$empty shows $shows',
    ({ status, optional, empty, shows }) => {
      const host = mountState({ status, optional, empty })
      const text = host.textContent ?? ''

      if (shows === 'loading') {
        expect(text).toBe('Loading…')
      }
      if (shows === 'error') {
        expect(text).toContain('Boom')
        expect(text).toContain('Try again')
        expect(text).not.toContain('Content')
      }
      if (shows === 'empty') {
        expect(text).toBe('Nothing here')
      }
      if (shows === 'content') {
        expect(text).toBe('Content')
      }
    },
  )

  it('emits retry only from the gated failure cell', () => {
    let retries = 0
    const gated = mountState({ status: 'error', optional: false, empty: false }, () => retries++)
    const retry = [...gated.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Try again',
    )
    retry?.click()
    expect(retries).toBe(1)

    const optional = mountState({ status: 'error', optional: true, empty: false }, () => retries++)
    expect(optional.querySelector('button')).toBeNull()
  })

  it('offers closing the page instead of retrying for bridge auth failures', () => {
    let retries = 0
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => retries++,
      new AppBridgeError('AUTH_REQUIRED', 'Login info unavailable'),
    )
    const button = host.querySelector('button')
    expect(button?.textContent?.trim()).toBe('Close')
    button?.click()
    expect(retries).toBe(0)
  })

  it('keeps retry for BRIDGE_UNAVAILABLE where there is no page to close', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new AppBridgeError('BRIDGE_UNAVAILABLE', 'Open this page in the App'),
    )
    expect(host.querySelector('button')?.textContent?.trim()).toBe('Try again')
  })
})
