// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, type VNodeChild } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { WeilaApiError } from '~/api/client'
import { AppBridgeError } from '~/bridge/errors'
import { closePage } from '~/bridge/close-page-bridge'
import QueryState from './QueryState.vue'

vi.mock('~/bridge/close-page-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/bridge/close-page-bridge')>()
  return { ...actual, closePage: vi.fn() }
})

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
  vi.clearAllMocks()
})

function mountState(
  props: { status: Status; optional: boolean; empty: boolean },
  onRetry: () => void = () => {},
  error: Error = new Error('Boom'),
  slots: Record<string, () => VNodeChild> = {},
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
        { default: () => h('p', 'Content'), ...slots },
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
          login: { title: 'Sign in' },
          error: { networkError: 'Network trouble' },
        },
      },
    }),
  )
  app.use(
    createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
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

  it('renders a custom loading slot while pending and gated', () => {
    const host = mountState(
      { status: 'pending', optional: false, empty: false },
      () => {},
      undefined,
      {
        loading: () => h('div', { class: 'skeleton' }, 'Skeleton'),
      },
    )

    expect(host.querySelector('.skeleton')?.textContent).toBe('Skeleton')
    expect(host.textContent).not.toContain('Loading…')
  })

  it('ignores the loading slot when optional', () => {
    const host = mountState(
      { status: 'pending', optional: true, empty: false },
      () => {},
      undefined,
      {
        loading: () => h('div', { class: 'skeleton' }, 'Skeleton'),
      },
    )

    expect(host.querySelector('.skeleton')).toBeNull()
  })

  it('wraps long error messages', () => {
    const host = mountState({ status: 'error', optional: false, empty: false })

    expect(host.querySelector('p')?.classList.contains('break-words')).toBe(true)
  })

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

  it('offers closing the page instead of retrying for other bridge failures', () => {
    let retries = 0
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => retries++,
      new AppBridgeError('NATIVE_ERROR', 'The page failed inside the app'),
    )
    const button = host.querySelector('button')
    expect(button?.textContent?.trim()).toBe('Close')
    button?.click()
    expect(retries).toBe(0)
    expect(vi.mocked(closePage)).toHaveBeenCalledTimes(1)
  })

  it('routes a bridge-unavailable browser visit to the login page', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new AppBridgeError('BRIDGE_UNAVAILABLE', 'Sign in to use this feature.'),
    )
    const link = host.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/login')
    expect(link?.textContent?.trim()).toBe('Sign in')
    expect(host.querySelector('button')).toBeNull()
  })

  it('maps a raw fetch failure to the localized network error', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new TypeError('Failed to fetch'),
    )
    expect(host.querySelector('p')?.textContent).toBe('Network trouble')
  })

  it('keeps an app-authored error message', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new Error('The device is invalid.'),
    )
    expect(host.querySelector('p')?.textContent).toBe('The device is invalid.')
  })

  it('keeps a server-provided message for API errors', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new WeilaApiError(1, 'server boom', 'Server said no'),
    )
    expect(host.querySelector('p')?.textContent).toBe('Server said no')
  })

  it('routes a rejected bridge session to the login page', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new AppBridgeError('AUTH_REQUIRED', 'Login info unavailable'),
    )
    const link = host.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/login')
    expect(link?.textContent?.trim()).toBe('Sign in')
    expect(host.querySelector('button')).toBeNull()
  })

  it('routes an expired API session to the login page', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new WeilaApiError(31, '', 'Your session has expired. Please reopen the page.'),
    )
    const link = host.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/login')
    expect(document.body.querySelector('.fixed.inset-0')).toBeNull()
    expect(host.querySelector('button')).toBeNull()
  })

  it('keeps the inline retry for a session-expiring error code other than 31', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new WeilaApiError(1, 'boom', 'boom'),
    )
    expect(
      [...host.querySelectorAll('button')].map((button) => button.textContent?.trim()),
    ).toContain('Try again')
  })

  it('presses the inline failure action through the shared press shortcut', () => {
    const host = mountState({ status: 'error', optional: false, empty: false })
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons).toHaveLength(1)
    expect(buttons[0]?.classList.contains('press')).toBe(true)
    expect(buttons[0]?.classList.contains('transition-transform')).toBe(false)
    expect(buttons[0]?.classList.contains('active:scale-[0.97]')).toBe(false)
  })

  it('presses the login action through the shared press shortcut', () => {
    const host = mountState(
      { status: 'error', optional: false, empty: false },
      () => {},
      new WeilaApiError(31, '', 'Your session has expired. Please reopen the page.'),
    )
    const link = host.querySelector('a')
    expect(link?.classList.contains('press')).toBe(true)
    expect(link?.classList.contains('transition-transform')).toBe(false)
    expect(link?.classList.contains('active:scale-[0.97]')).toBe(false)
  })
})
