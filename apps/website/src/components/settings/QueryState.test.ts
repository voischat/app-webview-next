// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import QueryState from './QueryState.vue'

type StateProps = {
  status: 'pending' | 'error' | 'success'
  optional?: boolean
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mountState(props: StateProps): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () => h(QueryState, props, { default: () => h('p', 'Content') }),
  })
  app.use(
    createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { translation: { loading: 'Loading…', retry: 'Try again' } } },
    }),
  )
  app.mount(host)
  active = { app, host }
  return host
}

describe('QueryState gate', () => {
  it('shows loading instead of the content while pending', () => {
    const host = mountState({ status: 'pending' })

    expect(host.textContent).toBe('Loading…')
  })

  it('shows the failure instead of the content after an error', () => {
    const host = mountState({ status: 'error' })

    expect(host.textContent).toContain('Try again')
    expect(host.textContent).not.toContain('Content')
  })

  it('renders the content for a successful query', () => {
    expect(mountState({ status: 'success' }).textContent).toBe('Content')
  })
})

describe('QueryState optional content', () => {
  it('renders the content while pending', () => {
    expect(mountState({ status: 'pending', optional: true }).textContent).toBe('Content')
  })

  it('renders the content after a failure', () => {
    const host = mountState({ status: 'error', optional: true })

    expect(host.textContent).toBe('Content')
  })
})
