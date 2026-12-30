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

function mountSlider(initial: number, labels: { minLabel?: string; maxLabel?: string } = {}) {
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
        minLabel: labels.minLabel,
        maxLabel: labels.maxLabel,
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

function sliderLabel(which: 'min' | 'max'): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-${which}-label]`)
  if (!el) throw new Error(`${which} label is missing`)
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

  it('moves the fill with the value fraction and follows external changes', async () => {
    const { value } = mountSlider(300)

    expect(sliderFill().style.width).toBe('12.5%')

    value.value = 1000
    await flush()
    expect(sliderFill().style.width).toBe('100%')

    value.value = 200
    await flush()
    expect(sliderFill().style.width).toBe('0%')
  })

  it('renders as a capsule with the value split, not a thumb knob', () => {
    mountSlider(300)
    const root = sliderRoot()

    expect(root.classList.contains('rounded-full')).toBe(true)
    expect(root.classList.contains('overflow-hidden')).toBe(true)
    expect(document.querySelector('[data-thumb]')).toBeNull()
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

  it('renders the min and max labels inside the capsule when given', () => {
    mountSlider(300, { minLabel: '200 m', maxLabel: '1000 m' })

    expect(sliderLabel('min').textContent).toBe('200 m')
    expect(sliderLabel('max').textContent).toBe('1000 m')
    for (const which of ['min', 'max'] as const) {
      const label = sliderLabel(which)
      expect(sliderRoot().contains(label)).toBe(true)
      expect(label.classList.contains('absolute')).toBe(true)
      expect(label.classList.contains('pointer-events-none')).toBe(true)
      expect(label.classList.contains('text-white/70')).toBe(true)
    }
    expect(sliderLabel('min').classList.contains('left-2')).toBe(true)
    expect(sliderLabel('max').classList.contains('right-2')).toBe(true)
    expect(sliderInput().compareDocumentPosition(sliderLabel('min'))).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    )
    expect(sliderInput().compareDocumentPosition(sliderLabel('max'))).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    )
  })

  it('renders no labels without the label props', () => {
    mountSlider(300)

    expect(document.querySelector('[data-min-label]')).toBeNull()
    expect(document.querySelector('[data-max-label]')).toBeNull()
  })
})
