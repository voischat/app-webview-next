// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import type { App, ShallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import type { ScrollPickerOptions } from '@ui-sdk/core'
import { installJsdomStubs } from '~/test/jsdom'
import ReminderTimeWheel from './ReminderTimeWheel.vue'

const pickerMock = vi.hoisted(() => ({
  bindScrollPicker: vi.fn(),
}))

vi.mock('@ui-sdk/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ui-sdk/core')>()),
  bindScrollPicker: pickerMock.bindScrollPicker,
}))

installJsdomStubs()

const ROW_HEIGHT = 44
const RECENTER_WAIT_MS = 260
const FLUSH_MS = 30

const originalRequestAnimationFrame = globalThis.requestAnimationFrame
const originalCancelAnimationFrame = globalThis.cancelAnimationFrame

interface PickerBinding {
  element: HTMLElement
  options: ScrollPickerOptions
  cleanup: ReturnType<typeof vi.fn>
}

interface MountedWheel {
  app: App
  host: HTMLElement
  model: ShallowRef<string>
  updates: string[]
}

const frames = new Map<number, FrameRequestCallback>()
let nextFrameId = 0
let bindings: PickerBinding[] = []
let active: MountedWheel | null = null

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        device: {
          reminderTime: 'Time',
          reminderAM: 'AM',
          reminderPM: 'PM',
          reminderPeriod: 'Period',
          reminderHour: 'Hour',
          reminderMinute: 'Minute',
        },
      },
    },
  })
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, FLUSH_MS))
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function flushFrames(): void {
  const pending = [...frames.values()]
  frames.clear()
  for (const callback of pending) callback(0)
}

function mountWheel(initial: string): MountedWheel {
  const model = shallowRef(initial)
  const updates: string[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ReminderTimeWheel, {
        modelValue: model.value,
        'onUpdate:modelValue': (value: string) => {
          updates.push(value)
          model.value = value
        },
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  const wheel = { app, host, model, updates }
  active = wheel
  return wheel
}

function disposeWheel(wheel: MountedWheel): void {
  if (active === wheel) active = null
  wheel.app.unmount()
  wheel.host.remove()
}

beforeEach(() => {
  bindings = []
  pickerMock.bindScrollPicker.mockReset()
  pickerMock.bindScrollPicker.mockImplementation(
    (element: HTMLElement, options?: ScrollPickerOptions) => {
      const cleanup = vi.fn()
      bindings.push({ element, options: options ?? {}, cleanup })
      return cleanup
    },
  )
  frames.clear()
  nextFrameId = 0
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback): number => {
    nextFrameId += 1
    frames.set(nextFrameId, callback)
    return nextFrameId
  }
  globalThis.cancelAnimationFrame = (handle: number): void => {
    frames.delete(handle)
  }
})

afterEach(() => {
  if (active) disposeWheel(active)
  active = null
  frames.clear()
  bindings = []
  globalThis.requestAnimationFrame = originalRequestAnimationFrame
  globalThis.cancelAnimationFrame = originalCancelAnimationFrame
})

function listboxes(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('[role="listbox"]')]
}

function listbox(host: HTMLElement, label: string): HTMLElement {
  const box = listboxes(host).find((item) => item.getAttribute('aria-label') === label)
  if (!box) throw new Error(`${label} listbox is missing`)
  return box
}

function renderedOptions(box: HTMLElement): HTMLElement[] {
  return [...box.querySelectorAll<HTMLElement>('[role="option"]')]
}

function exposedOptions(box: HTMLElement): HTMLElement[] {
  return renderedOptions(box).filter((option) => option.getAttribute('aria-hidden') !== 'true')
}

function optionAt(options: HTMLElement[], index: number): HTMLElement {
  const option = options[index]
  if (!option) throw new Error(`rendered option ${index} is missing`)
  return option
}

function labelOf(option: Element): string {
  return option.textContent?.trim() ?? ''
}

function selectedRenderedOption(box: HTMLElement): HTMLElement {
  const option = renderedOptions(box).find((item) => item.getAttribute('aria-selected') === 'true')
  if (!option) throw new Error('selected option is missing')
  return option
}

function selectedLabels(host: HTMLElement): string[] {
  return [
    ...host.querySelectorAll<HTMLElement>(
      '[role="option"][aria-selected="true"]:not([aria-hidden="true"])',
    ),
  ].map(labelOf)
}

function exposedOption(box: HTMLElement, label: string): HTMLElement {
  const option = exposedOptions(box).find((item) => labelOf(item) === label)
  if (!option) throw new Error(`${label} option is missing`)
  return option
}

function focusSelected(box: HTMLElement): HTMLElement {
  const option = selectedRenderedOption(box)
  option.focus()
  expect(document.activeElement).toBe(option)
  return option
}

function pressKey(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

function pickerBinding(host: HTMLElement, label: string): PickerBinding {
  const element = listbox(host, label)
  const binding = bindings.find((item) => item.element === element)
  if (!binding) throw new Error(`${label} picker is not bound`)
  return binding
}

function pickWith(host: HTMLElement, label: string, renderedIndex: number): void {
  const binding = pickerBinding(host, label)
  const onSelect = binding.options.onSelect
  if (!onSelect) throw new Error(`${label} picker has no onSelect`)
  onSelect(renderedIndex, { element: binding.element, event: new Event('scroll') })
}

function simulateScroll(box: HTMLElement, renderedIndex: number): void {
  box.scrollTop = renderedIndex * ROW_HEIGHT
  box.dispatchEvent(new Event('scroll'))
}

describe('ReminderTimeWheel structure', () => {
  it('renders three labelled listboxes with 2, 12 and 60 exposed options and hidden outer copies', () => {
    const { host } = mountWheel('17:32')
    const boxes = listboxes(host)

    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual(['Period', 'Hour', 'Minute'])
    expect(boxes.map((box) => renderedOptions(box).length)).toEqual([2, 36, 180])
    expect(boxes.map((box) => exposedOptions(box).length)).toEqual([2, 12, 60])
    expect(exposedOptions(listbox(host, 'Period')).map(labelOf)).toEqual(['AM', 'PM'])
    expect(exposedOptions(listbox(host, 'Hour')).map(labelOf)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      '11',
      '12',
    ])
    const minuteLabels = exposedOptions(listbox(host, 'Minute')).map(labelOf)
    expect(minuteLabels).toHaveLength(60)
    expect(minuteLabels[0]).toBe('00')
    expect(minuteLabels[59]).toBe('59')

    const copyCounts = [1, 3, 3]
    boxes.forEach((box, position) => {
      expect(box.classList.contains('reminder-time-column')).toBe(true)
      const copyCount = copyCounts[position]
      if (copyCount === undefined) throw new Error(`copy count ${position} is missing`)
      const count = exposedOptions(box).length
      const middleCopy = Math.floor(copyCount / 2)
      renderedOptions(box).forEach((option, index) => {
        const copy = Math.floor(index / count)
        expect(option.classList.contains('reminder-time-option')).toBe(true)
        expect(option.getAttribute('aria-hidden')).toBe(copy === middleCopy ? null : 'true')
      })
    })
  })

  it.each([
    { value: '17:32', labels: ['PM', '5', '32'], middleIndexes: [1, 16, 92] },
    { value: '00:05', labels: ['AM', '12', '05'], middleIndexes: [0, 23, 65] },
  ])('selects the middle-copy options for $value', ({ value, labels, middleIndexes }) => {
    const { host } = mountWheel(value)
    const boxes = listboxes(host)

    expect(selectedLabels(host)).toEqual(labels)
    boxes.forEach((box, position) => {
      const index = middleIndexes[position]
      if (index === undefined) throw new Error(`middle index ${position} is missing`)
      const selected = selectedRenderedOption(box)
      expect(selected).toBe(optionAt(renderedOptions(box), index))
      expect(selected.getAttribute('aria-hidden')).toBeNull()
      expect(selected.tabIndex).toBe(0)
      expect(box.scrollTop).toBe(index * ROW_HEIGHT)
    })
  })

  it('binds one scroll picker per column and cleans all three up on unmount', () => {
    const wheel = mountWheel('08:00')
    const boxes = listboxes(wheel.host)

    expect(bindings).toHaveLength(3)
    expect(bindings.map((binding) => binding.element)).toEqual(boxes)
    for (const binding of bindings) {
      expect(binding.options.onSelect).toEqual(expect.any(Function))
      expect(binding.cleanup).not.toHaveBeenCalled()
    }

    disposeWheel(wheel)

    for (const binding of bindings) {
      expect(binding.cleanup).toHaveBeenCalledTimes(1)
    }
  })
})

describe('ReminderTimeWheel scroll picker selection', () => {
  it('emits the merged time when the picker selects a middle-copy option', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    pickWith(host, 'Hour', 17)
    await flush()

    expect(updates).toEqual(['18:32'])
    expect(model.value).toBe('18:32')
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 17))
    expect(selectedLabels(host)).toEqual(['PM', '6', '32'])
  })

  it('does not emit again when the picker repeats the same logical option', async () => {
    const { host, updates } = mountWheel('17:32')

    pickWith(host, 'Hour', 17)
    await flush()
    expect(updates).toEqual(['18:32'])

    pickWith(host, 'Hour', 17)
    await flush()

    expect(updates).toEqual(['18:32'])
  })

  it('selects either of the two period options through the picker without copies', async () => {
    const { host, model, updates } = mountWheel('08:00')
    const period = listbox(host, 'Period')

    pickWith(host, 'Period', 1)
    await flush()

    expect(updates).toEqual(['20:00'])
    expect(model.value).toBe('20:00')
    expect(selectedRenderedOption(period)).toBe(optionAt(renderedOptions(period), 1))
    expect(selectedLabels(host)).toEqual(['PM', '8', '00'])
  })

  it('recenters an outer-copy picker selection into the middle copy without extra emits', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    simulateScroll(hour, 24)
    pickWith(host, 'Hour', 24)
    await flush()

    expect(updates).toEqual(['13:32'])
    expect(model.value).toBe('13:32')
    const outerOption = optionAt(renderedOptions(hour), 24)
    expect(selectedRenderedOption(hour)).toBe(outerOption)
    expect(outerOption.getAttribute('aria-hidden')).toBe('true')

    await wait(RECENTER_WAIT_MS)

    expect(updates).toEqual(['13:32'])
    expect(hour.scrollTop).toBe(12 * ROW_HEIGHT)
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 12))
    expect(selectedRenderedOption(hour).getAttribute('aria-hidden')).toBeNull()
    expect(selectedLabels(host)).toEqual(['PM', '1', '32'])
  })
})

describe('ReminderTimeWheel listbox clicks', () => {
  it('emits 17:45 when clicking the exposed minute 45 option', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const minute = listbox(host, 'Minute')
    const option = exposedOption(minute, '45')

    option.click()
    await flush()

    expect(updates).toEqual(['17:45'])
    expect(model.value).toBe('17:45')
    expect(renderedOptions(minute).indexOf(option)).toBe(105)
    expect(selectedRenderedOption(minute)).toBe(option)
    expect(selectedLabels(host)).toEqual(['PM', '5', '45'])
  })

  it('keeps the time and emits nothing when clicking the already selected option', async () => {
    const { host, updates } = mountWheel('08:00')
    const period = listbox(host, 'Period')

    selectedRenderedOption(period).click()
    await flush()

    expect(updates).toEqual([])
    expect(selectedLabels(host)).toEqual(['AM', '8', '00'])
  })

  it('selects an outer-copy hour option and recenters it to the middle copy', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    const outerHourOne = optionAt(renderedOptions(hour), 0)

    outerHourOne.click()
    await flush()

    expect(updates).toEqual(['13:32'])
    expect(model.value).toBe('13:32')
    expect(selectedRenderedOption(hour)).toBe(outerHourOne)
    expect(outerHourOne.getAttribute('aria-hidden')).toBe('true')

    simulateScroll(hour, 0)
    await wait(RECENTER_WAIT_MS)

    expect(updates).toEqual(['13:32'])
    expect(hour.scrollTop).toBe(12 * ROW_HEIGHT)
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 12))
    expect(selectedLabels(host)).toEqual(['PM', '1', '32'])
  })
})

describe('ReminderTimeWheel listbox keyboard', () => {
  it('moves the hour forward with ArrowDown on the focused selected option', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    const selected = focusSelected(hour)

    const event = pressKey(selected, 'ArrowDown')
    await flush()

    expect(event.defaultPrevented).toBe(true)
    expect(updates).toEqual(['18:32'])
    expect(model.value).toBe('18:32')
    expect(selectedLabels(host)).toEqual(['PM', '6', '32'])
    expect(renderedOptions(hour).indexOf(selectedRenderedOption(hour))).toBe(17)
  })

  it('wraps the hour upward through the adjacent rendered copy and recenters', async () => {
    const { host, model, updates } = mountWheel('01:30')
    const hour = listbox(host, 'Hour')
    const selected = focusSelected(hour)

    expect(renderedOptions(hour).indexOf(selected)).toBe(12)

    pressKey(selected, 'ArrowUp')
    await flush()

    expect(updates).toEqual(['00:30'])
    expect(model.value).toBe('00:30')
    const wrapped = optionAt(renderedOptions(hour), 11)
    expect(selectedRenderedOption(hour)).toBe(wrapped)
    expect(labelOf(wrapped)).toBe('12')
    expect(wrapped.getAttribute('aria-hidden')).toBe('true')
    expect(document.activeElement).toBe(wrapped)

    simulateScroll(hour, 11)
    await wait(RECENTER_WAIT_MS)

    expect(updates).toEqual(['00:30'])
    expect(hour.scrollTop).toBe(23 * ROW_HEIGHT)
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 23))
    expect(selectedLabels(host)).toEqual(['AM', '12', '30'])
  })

  it('moves the two-row period column from PM to AM without hidden copies', async () => {
    const { host, model, updates } = mountWheel('13:00')
    const period = listbox(host, 'Period')
    const selected = focusSelected(period)

    expect(renderedOptions(period)).toHaveLength(2)
    expect(renderedOptions(period).indexOf(selected)).toBe(1)

    pressKey(selected, 'ArrowDown')
    await flush()

    expect(updates).toEqual(['01:00'])
    expect(model.value).toBe('01:00')
    const wrapped = optionAt(renderedOptions(period), 0)
    expect(selectedRenderedOption(period)).toBe(wrapped)
    expect(labelOf(wrapped)).toBe('AM')
    expect(wrapped.getAttribute('aria-hidden')).toBeNull()
    expect(document.activeElement).toBe(wrapped)

    await wait(RECENTER_WAIT_MS)

    expect(updates).toEqual(['01:00'])
    expect(selectedRenderedOption(period)).toBe(wrapped)
    expect(selectedLabels(host)).toEqual(['AM', '1', '00'])
  })

  it('jumps the minute wheel to the middle-copy first and last logical option with Home and End', async () => {
    const { host, model, updates } = mountWheel('08:30')
    const minute = listbox(host, 'Minute')

    const initial = focusSelected(minute)
    expect(renderedOptions(minute).indexOf(initial)).toBe(90)

    const endEvent = pressKey(initial, 'End')
    await flush()

    expect(endEvent.defaultPrevented).toBe(true)
    expect(updates).toEqual(['08:59'])
    expect(model.value).toBe('08:59')
    const last = optionAt(renderedOptions(minute), 119)
    expect(selectedRenderedOption(minute)).toBe(last)
    expect(labelOf(last)).toBe('59')
    expect(last.getAttribute('aria-hidden')).toBeNull()
    expect(selectedLabels(host)).toEqual(['AM', '8', '59'])

    const next = focusSelected(minute)
    const homeEvent = pressKey(next, 'Home')
    await flush()

    expect(homeEvent.defaultPrevented).toBe(true)
    expect(updates).toEqual(['08:59', '08:00'])
    expect(model.value).toBe('08:00')
    const first = optionAt(renderedOptions(minute), 60)
    expect(selectedRenderedOption(minute)).toBe(first)
    expect(labelOf(first)).toBe('00')
    expect(first.getAttribute('aria-hidden')).toBeNull()
    expect(selectedLabels(host)).toEqual(['AM', '8', '00'])
  })
})

describe('ReminderTimeWheel model changes', () => {
  it('moves every column to the middle-copy option when the model changes from outside', async () => {
    const { host, model } = mountWheel('08:00')

    expect(selectedLabels(host)).toEqual(['AM', '8', '00'])

    model.value = '23:45'
    await flush()

    expect(selectedLabels(host)).toEqual(['PM', '11', '45'])
    const expected = [
      { label: 'Period', index: 1, text: 'PM' },
      { label: 'Hour', index: 22, text: '11' },
      { label: 'Minute', index: 105, text: '45' },
    ]
    for (const column of expected) {
      const box = listbox(host, column.label)
      const selected = selectedRenderedOption(box)
      expect(selected).toBe(optionAt(renderedOptions(box), column.index))
      expect(labelOf(selected)).toBe(column.text)
      expect(selected.getAttribute('aria-hidden')).toBeNull()
    }
  })

  it('keeps the exact copy selected when our own emit echoes back through the model', async () => {
    const { host, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    const outerHourOne = optionAt(renderedOptions(hour), 0)

    outerHourOne.click()
    await flush()

    expect(updates).toEqual(['13:32'])
    expect(selectedRenderedOption(hour)).toBe(outerHourOne)
  })
})

describe('ReminderTimeWheel keyboard focus ring', () => {
  it('shows the ring only when focus arrives from keyboard input', async () => {
    const { host } = mountWheel('08:00')
    const wheel = host.querySelector<HTMLElement>('.reminder-time-wheel')
    if (!wheel) throw new Error('wheel root is missing')
    const hour = listbox(host, 'Hour')

    window.dispatchEvent(new Event('pointerdown'))
    focusSelected(hour)
    await nextTick()
    expect(wheel.classList.contains('reminder-time-keyboard-focus')).toBe(false)

    window.dispatchEvent(new Event('pointerdown'))
    focusSelected(hour)
    pressKey(focusSelected(hour), 'ArrowDown')
    await flush()
    expect(wheel.classList.contains('reminder-time-keyboard-focus')).toBe(true)

    focusSelected(hour).blur()
    await nextTick()
    expect(wheel.classList.contains('reminder-time-keyboard-focus')).toBe(false)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    focusSelected(hour)
    await nextTick()
    expect(wheel.classList.contains('reminder-time-keyboard-focus')).toBe(true)
  })
})

describe('ReminderTimeWheel visual paint', () => {
  it('paints opacity, blur and rotation around the scroll center', () => {
    const { host } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    simulateScroll(hour, 17)
    flushFrames()

    const options = renderedOptions(hour)
    const center = optionAt(options, 17)
    expect(center.style.opacity).toBe('1')
    expect(center.style.filter).toBe('')
    expect(center.style.transform).toBe('')

    const aboveOne = optionAt(options, 16)
    expect(aboveOne.style.opacity).toBe('0.7')
    expect(aboveOne.style.filter).toBe('blur(0.94px)')
    expect(aboveOne.style.transform).toBe('perspective(700px) rotateX(13deg)')

    const belowOne = optionAt(options, 18)
    expect(belowOne.style.opacity).toBe('0.7')
    expect(belowOne.style.filter).toBe('blur(0.94px)')
    expect(belowOne.style.transform).toBe('perspective(700px) rotateX(-13deg)')

    const aboveTwo = optionAt(options, 15)
    expect(aboveTwo.style.opacity).toBe('0.4')
    expect(aboveTwo.style.filter).toBe('blur(2.04px)')
    expect(aboveTwo.style.transform).toBe('perspective(700px) rotateX(26deg)')

    const belowTwo = optionAt(options, 19)
    expect(belowTwo.style.opacity).toBe('0.4')
    expect(belowTwo.style.filter).toBe('blur(2.04px)')
    expect(belowTwo.style.transform).toBe('perspective(700px) rotateX(-26deg)')
  })

  it('repaints the column after a recenter jump', async () => {
    const { host } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    simulateScroll(hour, 24)
    pickWith(host, 'Hour', 24)
    await wait(RECENTER_WAIT_MS)

    expect(hour.scrollTop).toBe(12 * ROW_HEIGHT)
    const center = optionAt(renderedOptions(hour), 12)
    expect(center.style.opacity).toBe('1')
    expect(center.style.filter).toBe('')
    expect(center.style.transform).toBe('')
    const below = optionAt(renderedOptions(hour), 13)
    expect(below.style.opacity).toBe('0.7')
    expect(below.style.filter).toBe('blur(0.94px)')
    expect(below.style.transform).toBe('perspective(700px) rotateX(-13deg)')
  })
})

describe('ReminderTimeWheel continuous wrap normalization', () => {
  it('normalizes an outer copy during the scroll frame while the finger is still down', async () => {
    const { host, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    hour.dispatchEvent(new Event('touchstart', { bubbles: true }))
    simulateScroll(hour, 24)
    pickWith(host, 'Hour', 24)
    await flush()

    expect(updates).toEqual(['13:32'])
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 24))

    flushFrames()
    await nextTick()

    expect(hour.scrollTop).toBe(12 * ROW_HEIGHT)
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 12))
    const center = optionAt(renderedOptions(hour), 12)
    expect(center.style.opacity).toBe('1')
    expect(center.style.filter).toBe('')
    expect(center.style.transform).toBe('')
    expect(optionAt(renderedOptions(hour), 13).style.opacity).toBe('0.7')
    expect(updates).toEqual(['13:32'])
  })

  it('keeps wrapping across both copy boundaries while a drag continues', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    hour.dispatchEvent(new Event('touchstart', { bubbles: true }))
    const forward = [
      { rendered: 24, value: '13:32' },
      { rendered: 25, value: '14:32' },
      { rendered: 30, value: '19:32' },
      { rendered: 35, value: '12:32' },
    ]
    for (const step of forward) {
      simulateScroll(hour, step.rendered)
      pickWith(host, 'Hour', step.rendered)
      flushFrames()
      await nextTick()

      const base = step.rendered % 12
      expect(hour.scrollTop).toBe((12 + base) * ROW_HEIGHT)
      expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 12 + base))
      expect(model.value).toBe(step.value)
    }

    simulateScroll(hour, 10)
    pickWith(host, 'Hour', 10)
    flushFrames()
    await nextTick()

    expect(hour.scrollTop).toBe(22 * ROW_HEIGHT)
    expect(selectedRenderedOption(hour)).toBe(optionAt(renderedOptions(hour), 22))
    expect(model.value).toBe('23:32')
    expect(updates).toEqual(['13:32', '14:32', '19:32', '12:32', '23:32'])
  })

  it('clears pending recenter timers on unmount', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
    try {
      const wheel = mountWheel('17:32')
      const hour = listbox(wheel.host, 'Hour')
      const callCountBeforeClick = setTimeoutSpy.mock.calls.length

      optionAt(renderedOptions(hour), 0).click()
      await nextTick()

      expect(wheel.updates).toEqual(['13:32'])
      const recenterIndex = setTimeoutSpy.mock.calls.findIndex(
        (call, index) => index >= callCountBeforeClick && call[1] === 200,
      )
      expect(recenterIndex).toBeGreaterThanOrEqual(0)
      const recenterTimer = setTimeoutSpy.mock.results[recenterIndex]?.value
      expect(recenterTimer).toBeDefined()

      disposeWheel(wheel)

      expect(clearTimeoutSpy.mock.calls.some((call) => call[0] === recenterTimer)).toBe(true)
      await wait(RECENTER_WAIT_MS)
      expect(wheel.updates).toEqual(['13:32'])
    } finally {
      setTimeoutSpy.mockRestore()
      clearTimeoutSpy.mockRestore()
    }
  })
})
