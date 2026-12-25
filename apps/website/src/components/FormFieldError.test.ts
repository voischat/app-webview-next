// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import FormFieldError from './FormFieldError.vue'

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mountError(message?: string): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () => h(FormFieldError, message === undefined ? {} : { message }),
  })
  app.mount(host)
  active = { app, host }
  return host
}

describe('FormFieldError', () => {
  it('reserves its line even when there is no message', () => {
    const host = mountError()

    const wrapper = host.firstElementChild
    expect(wrapper?.tagName).toBe('DIV')
    expect(wrapper?.classList.contains('min-h-4')).toBe(true)
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.textContent?.trim()).toBe('')
  })

  it('renders the message inside the reserved wrapper as an alert', () => {
    const host = mountError('Enter a number')

    const wrapper = host.firstElementChild
    expect(wrapper?.tagName).toBe('DIV')
    const alert = wrapper?.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe('Enter a number')
    expect(alert?.classList.contains('text-danger')).toBe(true)
  })
})
