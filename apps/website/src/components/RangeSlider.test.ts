// @vitest-environment jsdom
import { checkPattern } from '@ui-sdk/core/testing'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, shallowRef } from 'vue'
import RangeSlider from './RangeSlider.vue'

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountSlider(initial: number) {
  const value = shallowRef(initial)
  const emitted: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(RangeSlider, {
        modelValue: value.value,
        min: 200,
        max: 1000,
        step: 50,
        ariaLabel: 'Fence radius',
        'onUpdate:modelValue': (next: number) => {
          emitted.push(next)
          value.value = next
        },
      }),
  })
  app.mount(host)
  active = { app, host }
  return { value, emitted, host }
}

function sliderInput(): HTMLInputElement {
  const el = document.querySelector<HTMLInputElement>('input[type="range"]')
  if (!el) throw new Error('slider input is missing')
  return el
}

function sliderRoot(): HTMLElement {
  const el = sliderInput().parentElement
  if (!el) throw new Error('slider root is missing')
  return el
}

function sliderFill(): HTMLElement {
  const el = document.querySelector<HTMLElement>('[data-fill]')
  if (!el) throw new Error('slider fill is missing')
  return el
}

function sliderThumb(): HTMLElement {
  const el = document.querySelector<HTMLElement>('[data-thumb]')
  if (!el) throw new Error('slider thumb is missing')
  return el
}

describe('RangeSlider', () => {
  it('carries the range contract and accessible name on the native input', () => {
    mountSlider(300)
    const input = sliderInput()

    expect(input.type).toBe('range')
    expect(input.min).toBe('200')
    expect(input.max).toBe('1000')
    expect(input.step).toBe('50')
    expect(input.getAttribute('aria-label')).toBe('Fence radius')
    expect(input.value).toBe('300')
  })

  it('emits update:modelValue as a number when the native input changes', async () => {
    const { emitted } = mountSlider(300)

    sliderInput().value = '450'
    sliderInput().dispatchEvent(new Event('input', { bubbles: true }))
    await flush()

    expect(emitted).toEqual([450])
    expect(sliderInput().value).toBe('450')
  })

  it('moves the fill and thumb with the value fraction and follows external changes', async () => {
    const { value } = mountSlider(300)

    expect(sliderFill().style.width).toBe('12.5%')
    expect(sliderThumb().style.left).toBe('12.5%')
    expect(sliderThumb().style.transform).toBe('translate(-50%, -50%)')

    value.value = 1000
    await flush()
    expect(sliderFill().style.width).toBe('100%')
    expect(sliderThumb().style.left).toBe('100%')

    value.value = 200
    await flush()
    expect(sliderFill().style.width).toBe('0%')
    expect(sliderThumb().style.left).toBe('0%')
  })

  it('rides the shared press and focus-ring conventions', () => {
    mountSlider(300)
    const root = sliderRoot()

    expect(root.classList.contains('press')).toBe(true)
    expect(root.classList.contains('focus-within:ring-2')).toBe(true)
    expect(root.classList.contains('focus-within:ring-primary/40')).toBe(true)
  })

  it('keeps the native slider keyboard behavior', async () => {
    mountSlider(300)

    await checkPattern(sliderInput(), 'slider')
  })
})
