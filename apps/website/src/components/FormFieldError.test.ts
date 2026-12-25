// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import FormFieldError from './FormFieldError.vue'

const COMPONENT_SOURCE = readFileSync(
  join(process.cwd(), 'src/components/FormFieldError.vue'),
  'utf8',
)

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

  it('reveals a message with the 150ms house ease-out entrance', () => {
    const host = mountError('Enter a number')

    const alert = host.querySelector('[role="alert"]')
    expect(alert?.classList.contains('form-error-reveal')).toBe(true)
    expect(COMPONENT_SOURCE).toContain('animation: form-error-reveal 150ms var(--ease-out) both')
    expect(COMPONENT_SOURCE).toContain('transform: translateY(-2px)')
  })

  it('keeps only the opacity fade under reduced motion', () => {
    const mediaStart = COMPONENT_SOURCE.indexOf('@media (prefers-reduced-motion: reduce)')
    expect(mediaStart).toBeGreaterThan(-1)

    const reduced = COMPONENT_SOURCE.slice(mediaStart)
    expect(reduced).toContain('animation-name: form-error-reveal-fade')
    expect(reduced).not.toContain('translateY')

    const fade = COMPONENT_SOURCE.slice(
      COMPONENT_SOURCE.indexOf('@keyframes form-error-reveal-fade'),
    )
    expect(fade).toContain('opacity: 0')
    expect(fade).not.toContain('transform')
  })
})
