// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, shallowRef } from 'vue'
import VerificationCodeInput from './VerificationCodeInput.vue'

interface MountOptions {
  initial?: string
  disabled?: boolean
  invalid?: boolean
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountInput(options: MountOptions = {}) {
  const model = shallowRef(options.initial ?? '')
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(VerificationCodeInput, {
        modelValue: model.value,
        'onUpdate:modelValue': (value: string) => {
          model.value = value
        },
        disabled: options.disabled ?? false,
        invalid: options.invalid ?? false,
        ariaLabel: 'Pairing code',
      }),
  })
  app.mount(host)
  active = { app, host }
  return { model, host }
}

function inputs(host: HTMLElement): HTMLInputElement[] {
  return Array.from(host.querySelectorAll<HTMLInputElement>('input'))
}

function typeValue(input: HTMLInputElement, value: string): void {
  input.focus()
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function pressKey(input: HTMLInputElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  input.dispatchEvent(event)
  return event
}

describe('VerificationCodeInput', () => {
  it('renders six labeled numeric boxes and focuses the first empty box', async () => {
    const { host } = mountInput()
    await flush()

    const boxes = inputs(host)
    expect(boxes).toHaveLength(6)
    expect(host.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Pairing code')
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual(
      Array.from({ length: 6 }, (_, index) => `Pairing code ${index + 1}`),
    )
    expect(boxes.every((box) => box.getAttribute('inputmode') === 'numeric')).toBe(true)
    expect(boxes[0]?.getAttribute('autocomplete')).toBe('one-time-code')
    expect(boxes[1]?.getAttribute('autocomplete')).toBe('off')
    expect(document.activeElement).toBe(boxes[0])
    expect(host.querySelectorAll('.code-box-frame')).toHaveLength(6)
    expect(host.querySelectorAll('.code-box-frame-focused')).toHaveLength(1)
  })

  it('fills digits in order and moves focus to the next box', async () => {
    const { model, host } = mountInput()
    const boxes = inputs(host)

    typeValue(boxes[0] ?? new HTMLInputElement(), '1')
    await flush()
    expect(model.value).toBe('1')
    expect(document.activeElement).toBe(boxes[1])

    typeValue(boxes[1] ?? new HTMLInputElement(), '2')
    await flush()
    expect(model.value).toBe('12')
    expect(boxes[0]?.value).toBe('1')
    expect(boxes[1]?.value).toBe('2')
  })

  it('rejects non-digits and clears the box', async () => {
    const { model, host } = mountInput()
    const box = inputs(host)[0]
    if (!box) throw new Error('first box is missing')

    typeValue(box, 'a')
    await flush()

    expect(model.value).toBe('')
    expect(box.value).toBe('')
  })

  it('spreads a multi-digit autofill across the boxes', async () => {
    const { model, host } = mountInput()
    const box = inputs(host)[0]
    if (!box) throw new Error('first box is missing')

    typeValue(box, '123456')
    await flush()

    expect(model.value).toBe('123456')
    expect(inputs(host).map((input) => input.value)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(document.activeElement).toBe(inputs(host)[5])
  })

  it('clears the focused digit on backspace and moves focus back', async () => {
    const { model, host } = mountInput({ initial: '123456' })
    const boxes = inputs(host)

    boxes[2]?.focus()
    const firstPress = pressKey(boxes[2] ?? new HTMLInputElement(), 'Backspace')
    await flush()

    expect(firstPress.defaultPrevented).toBe(true)
    expect(model.value).toBe('12456')
    expect(document.activeElement).toBe(boxes[1])
    expect(inputs(host).map((input) => input.value)).toEqual(['1', '2', '4', '5', '6', ''])

    inputs(host)[5]?.focus()
    pressKey(inputs(host)[5] ?? new HTMLInputElement(), 'Backspace')
    await flush()

    expect(model.value).toBe('12456')
    expect(document.activeElement).toBe(inputs(host)[4])
  })

  it('pastes a code into the boxes', async () => {
    const { model, host } = mountInput()
    const box = inputs(host)[0]
    if (!box) throw new Error('first box is missing')

    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => '12 34-56' },
    })
    box.dispatchEvent(paste)
    await flush()

    expect(paste.defaultPrevented).toBe(true)
    expect(model.value).toBe('123456')
    expect(inputs(host).map((input) => input.value)).toEqual(['1', '2', '3', '4', '5', '6'])
  })

  it('disables every box when disabled', () => {
    const { host } = mountInput({ disabled: true })

    expect(inputs(host).every((box) => box.disabled)).toBe(true)
  })

  it('marks the boxes invalid when invalid', () => {
    const { host } = mountInput({ initial: '12', invalid: true })

    const boxes = inputs(host)
    expect(boxes.every((box) => box.getAttribute('aria-invalid') === 'true')).toBe(true)
    expect(host.querySelectorAll('.code-box-frame-invalid')).toHaveLength(6)
    expect(host.querySelectorAll('.code-box-frame-focused')).toHaveLength(0)
  })
})
