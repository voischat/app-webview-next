// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import type { App, ShallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import { installJsdomStubs } from '~/test/jsdom'
import ReminderTimeWheel from './ReminderTimeWheel.vue'

installJsdomStubs()

const ROW_HEIGHT = 44
const WHEEL_HEIGHT = 220
const RECT_TOP = 100
const RECT_CENTER = RECT_TOP + WHEEL_HEIGHT / 2
const SETTLE_WAIT_MS = 150
const REFERENCE_WIDTH = 375
const originalInnerWidth = window.innerWidth

const originalRequestAnimationFrame = globalThis.requestAnimationFrame
const originalCancelAnimationFrame = globalThis.cancelAnimationFrame

interface MountedWheel {
  app: App
  host: HTMLElement
  model: ShallowRef<string>
  updates: string[]
}

interface Paint {
  opacity: string
  filter: string
  transform: string
}

const frames = new Map<number, FrameRequestCallback>()
let nextFrameId = 0
let mounted: MountedWheel[] = []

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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function stepFrames(timestamp: number): void {
  const pending = [...frames.values()]
  frames.clear()
  for (const callback of pending) callback(timestamp)
}

function mountWheel(initial: string): MountedWheel {
  window.innerWidth = REFERENCE_WIDTH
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
  mounted.push(wheel)
  return wheel
}

function disposeWheel(wheel: MountedWheel): void {
  const index = mounted.indexOf(wheel)
  if (index >= 0) mounted.splice(index, 1)
  wheel.app.unmount()
  wheel.host.remove()
}

beforeEach(() => {
  frames.clear()
  nextFrameId = 0
  mounted = []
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
  for (const wheel of mounted.slice()) disposeWheel(wheel)
  mounted = []
  frames.clear()
  vi.restoreAllMocks()
  window.innerWidth = originalInnerWidth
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

function options(box: HTMLElement): HTMLElement[] {
  return [...box.querySelectorAll<HTMLElement>('[role="option"]')]
}

function optionAt(box: HTMLElement, index: number): HTMLElement {
  const option = options(box)[index]
  if (!option) throw new Error(`option ${index} is missing`)
  return option
}

function labelOf(option: Element): string {
  return option.textContent?.trim() ?? ''
}

function selectedOption(box: HTMLElement): HTMLElement {
  const option = options(box).find((item) => item.getAttribute('aria-selected') === 'true')
  if (!option) throw new Error('selected option is missing')
  return option
}

function selectedLabels(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLElement>('[role="option"][aria-selected="true"]')].map(
    labelOf,
  )
}

function expectSelected(box: HTMLElement, index: number): void {
  const all = options(box)
  const selected = selectedOption(box)
  expect(selected).toBe(optionAt(box, index))
  expect(box.getAttribute('aria-activedescendant')).toBe(selected.id)
  expect(all.filter((item) => item.getAttribute('aria-selected') === 'true')).toHaveLength(1)
  expect(all.filter((item) => item.getAttribute('aria-selected') === 'false')).toHaveLength(
    all.length - 1,
  )
}

function expectPaint(option: HTMLElement, paint: Paint): void {
  expect(option.style.opacity).toBe(paint.opacity)
  expect(option.style.filter).toBe(paint.filter)
  expect(option.style.transform).toBe(paint.transform)
}

function stubRect(element: HTMLElement): void {
  // SAFETY: the tap handler reads only top and height from the rect.
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    top: RECT_TOP,
    height: WHEEL_HEIGHT,
  } as DOMRect)
}

function clickAt(element: HTMLElement, clientY: number): void {
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientY }))
}

interface PointerInit {
  clientY: number
  timeStamp: number
  pointerId?: number
  button?: number
}

function pointerEvent(type: string, init: PointerInit): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientY: init.clientY,
    pointerId: init.pointerId ?? 1,
  })
  Object.defineProperty(event, 'timeStamp', { value: init.timeStamp })
  return event
}

function focusElement(element: HTMLElement): void {
  element.focus()
  expect(document.activeElement).toBe(element)
}

function pressKey(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

function wheelEvent(deltaY: number): WheelEvent {
  return new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
}

describe('ReminderTimeWheel structure', () => {
  it('renders three labelled listboxes with each logical option once', () => {
    const { host } = mountWheel('17:32')
    const boxes = listboxes(host)

    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual(['Period', 'Hour', 'Minute'])
    expect(boxes.map((box) => options(box).length)).toEqual([2, 12, 60])
    expect(boxes.map((box) => box.getAttribute('tabindex'))).toEqual(['0', '0', '0'])
    expect(boxes.every((box) => box.classList.contains('reminder-time-column'))).toBe(true)
    expect(host.querySelector('.reminder-time-band')?.getAttribute('aria-hidden')).toBe('true')

    expect(options(listbox(host, 'Period')).map(labelOf)).toEqual(['AM', 'PM'])
    expect(options(listbox(host, 'Hour')).map(labelOf)).toEqual([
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
    const minuteLabels = options(listbox(host, 'Minute')).map(labelOf)
    expect(minuteLabels).toHaveLength(60)
    expect(minuteLabels[0]).toBe('00')
    expect(minuteLabels[59]).toBe('59')

    for (const box of boxes) {
      for (const option of options(box)) {
        expect(option.classList.contains('reminder-time-option')).toBe(true)
        expect(option.getAttribute('aria-hidden')).toBeNull()
      }
    }
  })

  it.each([
    { value: '17:32', labels: ['PM', '5', '32'], indexes: [1, 4, 32] },
    { value: '00:05', labels: ['AM', '12', '05'], indexes: [0, 11, 5] },
  ])(
    'exposes $value through aria-selected and aria-activedescendant',
    ({ value, labels, indexes }) => {
      const { host } = mountWheel(value)

      expect(selectedLabels(host)).toEqual(labels)
      const boxes = listboxes(host)
      boxes.forEach((box, position) => {
        const index = indexes[position]
        if (index === undefined) throw new Error(`index ${position} is missing`)
        expectSelected(box, index)
      })
    },
  )

  it('keeps option ids unique per wheel instance and stable across renders', async () => {
    const first = mountWheel('08:00')
    const second = mountWheel('09:00')
    const idsOf = (host: HTMLElement): string[] =>
      [...host.querySelectorAll<HTMLElement>('[role="option"]')].map((option) => option.id)
    const firstIds = idsOf(first.host)
    const secondIds = idsOf(second.host)

    expect(firstIds.filter((id) => id.length === 0)).toEqual([])
    expect(firstIds.filter((id) => secondIds.includes(id))).toEqual([])

    const hour = listbox(first.host, 'Hour')
    const before = options(hour).map((option) => option.id)
    focusElement(hour)
    pressKey(hour, 'ArrowDown')
    await nextTick()

    expect(options(hour).map((option) => option.id)).toEqual(before)
  })
})

describe('ReminderTimeWheel visual paint', () => {
  const CENTER: Paint = {
    opacity: '1',
    filter: '',
    transform: 'translate3d(0px, 88px, 0px)',
  }
  const ABOVE_ONE: Paint = {
    opacity: '0.7',
    filter: 'blur(0.94px)',
    transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
  }
  const BELOW_ONE: Paint = {
    opacity: '0.7',
    filter: 'blur(0.94px)',
    transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
  }
  const ABOVE_TWO: Paint = {
    opacity: '0.4',
    filter: 'blur(2.04px)',
    transform: 'translate3d(0px, 0px, 0px) perspective(700px) rotateX(26deg)',
  }
  const BELOW_TWO: Paint = {
    opacity: '0.4',
    filter: 'blur(2.04px)',
    transform: 'translate3d(0px, 176px, 0px) perspective(700px) rotateX(-26deg)',
  }

  it('paints the starting selection with centered, adjacent and fading rows', () => {
    const { host } = mountWheel('17:32')
    const period = listbox(host, 'Period')
    const hour = listbox(host, 'Hour')

    expectPaint(optionAt(period, 1), CENTER)
    expectPaint(optionAt(period, 0), ABOVE_ONE)
    expectPaint(optionAt(hour, 4), CENTER)
    expectPaint(optionAt(hour, 3), ABOVE_ONE)
    expectPaint(optionAt(hour, 5), BELOW_ONE)
    expectPaint(optionAt(hour, 2), ABOVE_TWO)
    expectPaint(optionAt(hour, 6), BELOW_TWO)
    expect(optionAt(hour, 0).style.opacity).toBe('0')
    expect(optionAt(hour, 8).style.opacity).toBe('0')
  })

  it('repaints at the scaled row height after the viewport changes to 414px', async () => {
    const { host } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    window.innerWidth = 414
    window.dispatchEvent(new Event('resize'))
    await nextTick()

    const scale = 414 / 375
    const row = ROW_HEIGHT * scale
    const inset = (WHEEL_HEIGHT * scale - row) / 2
    const round2 = (value: number): number => Math.round(value * 100) / 100
    expectPaint(optionAt(hour, 4), {
      opacity: '1',
      filter: '',
      transform: `translate3d(0px, ${round2(inset)}px, 0px)`,
    })
    expectPaint(optionAt(hour, 3), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: `translate3d(0px, ${round2(inset - row)}px, 0px) perspective(700px) rotateX(13deg)`,
    })
  })

  it('paints opacity, blur and rotation for offsets 0, ±1, ±2 and ±3', () => {
    const { host } = mountWheel('17:32')
    const minute = listbox(host, 'Minute')
    const cases: Array<{ index: number; paint: Paint }> = [
      {
        index: 29,
        paint: {
          opacity: '0.1',
          filter: 'blur(2.4px)',
          transform: 'translate3d(0px, -44px, 0px) perspective(700px) rotateX(26deg)',
        },
      },
      { index: 30, paint: ABOVE_TWO },
      { index: 31, paint: ABOVE_ONE },
      { index: 32, paint: CENTER },
      { index: 33, paint: BELOW_ONE },
      { index: 34, paint: BELOW_TWO },
      {
        index: 35,
        paint: {
          opacity: '0.1',
          filter: 'blur(2.4px)',
          transform: 'translate3d(0px, 220px, 0px) perspective(700px) rotateX(-26deg)',
        },
      },
    ]

    for (const row of cases) expectPaint(optionAt(minute, row.index), row.paint)
    expect(optionAt(minute, 28).style.opacity).toBe('0')
    expect(optionAt(minute, 36).style.opacity).toBe('0')
  })
})

describe('ReminderTimeWheel pointer drag', () => {
  it('follows the finger by dy / row height and emits as rows cross the center', () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 178, timeStamp: 16 }))

    expect(updates).toEqual(['18:32'])
    expect(model.value).toBe('18:32')
    expectPaint(optionAt(hour, 4), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 66px, 0px) perspective(700px) rotateX(6.5deg)',
    })
    expectPaint(optionAt(hour, 5), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })

    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 156, timeStamp: 32 }))

    expect(updates).toEqual(['18:32'])
    expectPaint(optionAt(hour, 5), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })

    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 112, timeStamp: 48 }))

    expect(updates).toEqual(['18:32', '19:32'])
    expect(model.value).toBe('19:32')
    expectSelected(hour, 6)
    expect(selectedLabels(host)).toEqual(['PM', '7', '32'])
    expectPaint(optionAt(hour, 6), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })

    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 112, timeStamp: 200 }))
    expect(updates).toEqual(['18:32', '19:32'])
  })

  it('wraps the hour continuously across 12 to 1 without resetting position', () => {
    const { host, model, updates } = mountWheel('12:30')
    const hour = listbox(host, 'Hour')
    expect(selectedLabels(host)).toEqual(['PM', '12', '30'])

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 156, timeStamp: 16 }))

    expect(updates).toEqual(['13:30'])
    expect(model.value).toBe('13:30')
    expectSelected(hour, 0)
    expectPaint(optionAt(hour, 11), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expectPaint(optionAt(hour, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })

    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 134, timeStamp: 32 }))

    expect(updates).toEqual(['13:30', '14:30'])
    expectPaint(optionAt(hour, 0), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 66px, 0px) perspective(700px) rotateX(6.5deg)',
    })
    expectPaint(optionAt(hour, 1), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })

    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 134, timeStamp: 200 }))
    stepFrames(0)
    stepFrames(1000)

    expect(updates).toEqual(['13:30', '14:30'])
    expectPaint(optionAt(hour, 1), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 0), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
  })

  it('wraps the minute continuously across 59 to 00 without resetting position', () => {
    const { host, model, updates } = mountWheel('17:59')
    const minute = listbox(host, 'Minute')
    expect(selectedLabels(host)).toEqual(['PM', '5', '59'])

    minute.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    minute.dispatchEvent(pointerEvent('pointermove', { clientY: 178, timeStamp: 16 }))

    expect(updates).toEqual(['17:00'])
    expect(model.value).toBe('17:00')
    expectSelected(minute, 0)
    expectPaint(optionAt(minute, 59), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 66px, 0px) perspective(700px) rotateX(6.5deg)',
    })
    expectPaint(optionAt(minute, 0), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })

    minute.dispatchEvent(pointerEvent('pointermove', { clientY: 156, timeStamp: 32 }))

    expect(updates).toEqual(['17:00'])
    expectPaint(optionAt(minute, 59), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expectPaint(optionAt(minute, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })

    minute.dispatchEvent(pointerEvent('pointermove', { clientY: 134, timeStamp: 48 }))

    expect(updates).toEqual(['17:00', '17:01'])
    expect(model.value).toBe('17:01')
    expectPaint(optionAt(minute, 0), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 66px, 0px) perspective(700px) rotateX(6.5deg)',
    })
    expectPaint(optionAt(minute, 1), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })

    minute.dispatchEvent(pointerEvent('pointerup', { clientY: 134, timeStamp: 200 }))
  })

  it('clamps the period column at both ends', async () => {
    const { host, model, updates } = mountWheel('13:00')
    const period = listbox(host, 'Period')

    period.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    period.dispatchEvent(pointerEvent('pointermove', { clientY: 244, timeStamp: 16 }))

    expect(updates).toEqual(['01:00'])
    expect(model.value).toBe('01:00')
    expectSelected(period, 0)
    expectPaint(optionAt(period, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(period, 1), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
    })

    period.dispatchEvent(pointerEvent('pointermove', { clientY: 288, timeStamp: 32 }))

    expect(updates).toEqual(['01:00'])
    expectPaint(optionAt(period, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })

    await nextTick()

    period.dispatchEvent(pointerEvent('pointermove', { clientY: 156, timeStamp: 48 }))

    expect(updates).toEqual(['01:00', '13:00'])
    expect(model.value).toBe('13:00')
    expectSelected(period, 1)
    expectPaint(optionAt(period, 0), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expectPaint(optionAt(period, 1), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })

    period.dispatchEvent(pointerEvent('pointermove', { clientY: 112, timeStamp: 64 }))

    expect(updates).toEqual(['01:00', '13:00'])
    period.dispatchEvent(pointerEvent('pointerup', { clientY: 112, timeStamp: 200 }))
  })

  it('snaps to the nearest row on pointerup without a fling', () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 90, timeStamp: 16 }))

    expect(model.value).toBe('20:32')
    expect(updates).toEqual(['20:32'])
    expectPaint(optionAt(hour, 6), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 66px, 0px) perspective(700px) rotateX(6.5deg)',
    })
    expectPaint(optionAt(hour, 7), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })

    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 90, timeStamp: 200 }))
    expect(updates).toEqual(['20:32'])
    expect(frames.size).toBe(1)

    stepFrames(0)
    expectPaint(optionAt(hour, 7), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })

    stepFrames(1000)
    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 7), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 6), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expect(updates).toEqual(['20:32'])
  })

  it('projects a flick forward across the cyclic wrap on pointerup', () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 156, timeStamp: 16 }))
    expect(updates).toEqual(['18:32'])

    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 156, timeStamp: 20 }))

    expect(model.value).toBe('13:32')
    expect(updates).toEqual(['18:32', '13:32'])
    expectSelected(hour, 0)
    expect(frames.size).toBe(1)

    stepFrames(0)
    stepFrames(1000)

    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 11), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expect(updates).toEqual(['18:32', '13:32'])
  })
})

describe('ReminderTimeWheel taps', () => {
  it('selects the tapped row and animates it to the center', () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    stubRect(hour)

    clickAt(hour, RECT_CENTER + ROW_HEIGHT)

    expect(updates).toEqual(['18:32'])
    expect(model.value).toBe('18:32')
    expectSelected(hour, 5)
    expect(selectedLabels(host)).toEqual(['PM', '6', '32'])
    expect(frames.size).toBe(1)
    expectPaint(optionAt(hour, 5), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
    })

    stepFrames(0)
    stepFrames(1000)

    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 5), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 4), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expect(updates).toEqual(['18:32'])
  })

  it('animates a tap across the cyclic wrap boundary forward', () => {
    const { host, updates } = mountWheel('00:30')
    const hour = listbox(host, 'Hour')
    expect(selectedLabels(host)).toEqual(['AM', '12', '30'])
    stubRect(hour)

    clickAt(hour, RECT_CENTER + ROW_HEIGHT)

    expect(updates).toEqual(['01:30'])
    expectSelected(hour, 0)
    expect(frames.size).toBe(1)

    stepFrames(0)
    stepFrames(95)
    expectPaint(optionAt(hour, 0), {
      opacity: '0.96',
      filter: '',
      transform: 'translate3d(0px, 93.5px, 0px) perspective(700px) rotateX(-1.62deg)',
    })

    stepFrames(1000)
    expectPaint(optionAt(hour, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 11), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expect(updates).toEqual(['01:30'])
  })

  it('emits nothing when tapping the already selected row', () => {
    const { host, updates } = mountWheel('08:00')
    const hour = listbox(host, 'Hour')
    const minute = listbox(host, 'Minute')
    stubRect(hour)
    stubRect(minute)

    clickAt(hour, RECT_CENTER)
    clickAt(minute, RECT_CENTER)

    expect(updates).toEqual([])
    expect(frames.size).toBe(0)
    expect(selectedLabels(host)).toEqual(['AM', '8', '00'])
    expectSelected(hour, 7)
    expectSelected(minute, 0)
  })

  it('suppresses the click that follows a drag and resets for the next tap', () => {
    const { host, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    stubRect(hour)

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 112, timeStamp: 16 }))
    expect(updates).toEqual(['19:32'])
    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 112, timeStamp: 200 }))
    expect(updates).toEqual(['19:32'])

    clickAt(hour, RECT_CENTER + ROW_HEIGHT)
    expect(updates).toEqual(['19:32'])
    expect(frames.size).toBe(0)
    expect(selectedLabels(host)).toEqual(['PM', '7', '32'])

    clickAt(hour, RECT_CENTER + ROW_HEIGHT)
    expect(updates).toEqual(['19:32', '20:32'])
    expect(frames.size).toBe(1)
  })

  it('selects a row targeted directly by a synthetic option click', () => {
    const { host, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    optionAt(hour, 2).click()

    expect(updates).toEqual(['15:32'])
    expectSelected(hour, 2)
    expect(frames.size).toBe(1)
  })
})

describe('ReminderTimeWheel keyboard', () => {
  it('moves the hour forward and wraps 12 to 1 with ArrowDown, emitting once per key', async () => {
    const { host, model, updates } = mountWheel('12:30')
    const hour = listbox(host, 'Hour')
    focusElement(hour)
    expect(selectedLabels(host)).toEqual(['PM', '12', '30'])

    const first = pressKey(hour, 'ArrowDown')

    expect(first.defaultPrevented).toBe(true)
    expect(updates).toEqual(['13:30'])
    expect(model.value).toBe('13:30')
    expectSelected(hour, 0)
    expect(selectedLabels(host)).toEqual(['PM', '1', '30'])
    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 0), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    await nextTick()

    const second = pressKey(hour, 'ArrowDown')

    expect(second.defaultPrevented).toBe(true)
    expect(updates).toEqual(['13:30', '14:30'])
    expect(model.value).toBe('14:30')
    expectSelected(hour, 1)
    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 1), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
  })

  it('moves the hour backward and wraps 1 to 12 with ArrowUp', () => {
    const { host, model, updates } = mountWheel('13:30')
    const hour = listbox(host, 'Hour')
    focusElement(hour)

    const event = pressKey(hour, 'ArrowUp')

    expect(event.defaultPrevented).toBe(true)
    expect(updates).toEqual(['12:30'])
    expect(model.value).toBe('12:30')
    expectSelected(hour, 11)
    expect(selectedLabels(host)).toEqual(['PM', '12', '30'])
    expect(frames.size).toBe(0)

    expectPaint(optionAt(hour, 11), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 0), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
    })
  })

  it('wraps the minute column in both directions with ArrowUp and ArrowDown', async () => {
    const { host, model, updates } = mountWheel('17:00')
    const minute = listbox(host, 'Minute')
    focusElement(minute)

    const up = pressKey(minute, 'ArrowUp')

    expect(up.defaultPrevented).toBe(true)
    expect(updates).toEqual(['17:59'])
    expect(model.value).toBe('17:59')
    expectSelected(minute, 59)
    await nextTick()

    const down = pressKey(minute, 'ArrowDown')

    expect(down.defaultPrevented).toBe(true)
    expect(updates).toEqual(['17:59', '17:00'])
    expect(model.value).toBe('17:00')
    expectSelected(minute, 0)
    expect(selectedLabels(host)).toEqual(['PM', '5', '00'])
  })

  it('moves one screenful of four rows with PageDown and PageUp', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    const minute = listbox(host, 'Minute')
    focusElement(hour)

    const pageDown = pressKey(hour, 'PageDown')

    expect(pageDown.defaultPrevented).toBe(true)
    expect(updates).toEqual(['21:32'])
    expect(model.value).toBe('21:32')
    expectSelected(hour, 8)
    await nextTick()

    const pageUp = pressKey(hour, 'PageUp')

    expect(pageUp.defaultPrevented).toBe(true)
    expect(updates).toEqual(['21:32', '17:32'])
    expectSelected(hour, 4)
    await nextTick()

    pressKey(minute, 'PageDown')
    expect(updates).toEqual(['21:32', '17:32', '17:36'])
    expectSelected(minute, 36)
    await nextTick()

    pressKey(minute, 'PageUp')
    expect(updates).toEqual(['21:32', '17:32', '17:36', '17:32'])
    expectSelected(minute, 32)
    expect(model.value).toBe('17:32')
  })

  it('wraps PageDown and PageUp on cyclic columns', async () => {
    const { host, updates } = mountWheel('17:59')
    const minute = listbox(host, 'Minute')
    focusElement(minute)

    pressKey(minute, 'PageDown')
    expect(updates).toEqual(['17:03'])
    await nextTick()

    pressKey(minute, 'PageUp')
    expect(updates).toEqual(['17:03', '17:59'])
  })

  it('jumps to the first and last logical option with Home and End', async () => {
    const { host, model, updates } = mountWheel('08:30')
    const minute = listbox(host, 'Minute')
    const hour = listbox(host, 'Hour')
    focusElement(minute)

    const end = pressKey(minute, 'End')

    expect(end.defaultPrevented).toBe(true)
    expect(updates).toEqual(['08:59'])
    expect(model.value).toBe('08:59')
    expectSelected(minute, 59)
    expect(selectedLabels(host)).toEqual(['AM', '8', '59'])
    await nextTick()

    const home = pressKey(minute, 'Home')

    expect(home.defaultPrevented).toBe(true)
    expect(updates).toEqual(['08:59', '08:00'])
    expectSelected(minute, 0)
    await nextTick()

    focusElement(hour)
    const hourEnd = pressKey(hour, 'End')

    expect(hourEnd.defaultPrevented).toBe(true)
    expect(updates).toEqual(['08:59', '08:00', '00:00'])
    expect(model.value).toBe('00:00')
    expectSelected(hour, 11)
    expect(selectedLabels(host)).toEqual(['AM', '12', '00'])
    await nextTick()

    pressKey(hour, 'Home')
    expect(updates).toEqual(['08:59', '08:00', '00:00', '01:00'])
    expect(model.value).toBe('01:00')
    expectSelected(hour, 0)
    expect(selectedLabels(host)).toEqual(['AM', '1', '00'])
  })

  it('clamps the period column at both ends instead of wrapping', async () => {
    const { host, model, updates } = mountWheel('13:00')
    const period = listbox(host, 'Period')
    focusElement(period)

    const down = pressKey(period, 'ArrowDown')

    expect(down.defaultPrevented).toBe(true)
    expect(updates).toEqual([])
    expect(model.value).toBe('13:00')
    expectSelected(period, 1)

    const up = pressKey(period, 'ArrowUp')

    expect(up.defaultPrevented).toBe(true)
    expect(updates).toEqual(['01:00'])
    expect(model.value).toBe('01:00')
    expectSelected(period, 0)
    await nextTick()

    const upAgain = pressKey(period, 'ArrowUp')

    expect(upAgain.defaultPrevented).toBe(true)
    expect(updates).toEqual(['01:00'])
    expectSelected(period, 0)

    const home = pressKey(period, 'Home')

    expect(home.defaultPrevented).toBe(true)
    expect(updates).toEqual(['01:00'])

    const end = pressKey(period, 'End')

    expect(end.defaultPrevented).toBe(true)
    expect(updates).toEqual(['01:00', '13:00'])
    expect(model.value).toBe('13:00')
    expectSelected(period, 1)
  })
})

describe('ReminderTimeWheel keyboard focus ring', () => {
  it('shows the ring only when focus arrives from keyboard input', async () => {
    const { host } = mountWheel('08:00')
    const root = host.querySelector<HTMLElement>('.reminder-time-wheel')
    if (!root) throw new Error('wheel root is missing')
    const hour = listbox(host, 'Hour')

    window.dispatchEvent(new Event('pointerdown'))
    focusElement(hour)
    await nextTick()
    expect(root.classList.contains('reminder-time-keyboard-focus')).toBe(false)

    window.dispatchEvent(new Event('pointerdown'))
    focusElement(hour)
    pressKey(hour, 'ArrowDown')
    await nextTick()
    expect(root.classList.contains('reminder-time-keyboard-focus')).toBe(true)

    window.dispatchEvent(new Event('touchstart'))
    await nextTick()
    expect(root.classList.contains('reminder-time-keyboard-focus')).toBe(false)

    pressKey(hour, 'ArrowDown')
    await nextTick()
    expect(root.classList.contains('reminder-time-keyboard-focus')).toBe(true)

    hour.blur()
    await nextTick()
    expect(root.classList.contains('reminder-time-keyboard-focus')).toBe(false)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    focusElement(hour)
    await nextTick()
    expect(root.classList.contains('reminder-time-keyboard-focus')).toBe(true)
  })
})

describe('ReminderTimeWheel model changes', () => {
  it('moves selections and paint when the model changes from outside', async () => {
    const { host, model } = mountWheel('08:00')
    expect(selectedLabels(host)).toEqual(['AM', '8', '00'])

    model.value = '23:45'
    await nextTick()

    expect(selectedLabels(host)).toEqual(['PM', '11', '45'])
    const period = listbox(host, 'Period')
    const hour = listbox(host, 'Hour')
    const minute = listbox(host, 'Minute')
    expectSelected(period, 1)
    expectSelected(hour, 10)
    expectSelected(minute, 45)
    expectPaint(optionAt(period, 1), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(period, 0), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expectPaint(optionAt(hour, 10), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 9), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expectPaint(optionAt(hour, 11), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
    })
    expectPaint(optionAt(minute, 45), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(minute, 44), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expectPaint(optionAt(minute, 46), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
    })
  })

  it('cancels a running animation and snaps to the new external time', async () => {
    const { host, model } = mountWheel('08:00')
    const hour = listbox(host, 'Hour')
    stubRect(hour)
    clickAt(hour, RECT_CENTER + ROW_HEIGHT)
    expect(frames.size).toBe(1)

    stepFrames(0)
    stepFrames(95)
    expectPaint(optionAt(hour, 8), {
      opacity: '0.96',
      filter: '',
      transform: 'translate3d(0px, 93.5px, 0px) perspective(700px) rotateX(-1.62deg)',
    })

    model.value = '23:45'
    await nextTick()

    expectSelected(hour, 10)
    expectPaint(optionAt(hour, 10), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 8), {
      opacity: '0.4',
      filter: 'blur(2.04px)',
      transform: 'translate3d(0px, 0px, 0px) perspective(700px) rotateX(26deg)',
    })

    stepFrames(1000)
    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 10), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 8), {
      opacity: '0.4',
      filter: 'blur(2.04px)',
      transform: 'translate3d(0px, 0px, 0px) perspective(700px) rotateX(26deg)',
    })
  })

  it('leaves the drag position untouched when its own emit echoes through the model', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 0 }))
    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 94.4, timeStamp: 16 }))

    expect(updates).toEqual(['19:32'])
    expect(model.value).toBe('19:32')
    expectSelected(hour, 6)

    await nextTick()

    expect(updates).toEqual(['19:32'])
    expectPaint(optionAt(hour, 6), {
      opacity: '0.88',
      filter: 'blur(0.28px)',
      transform: 'translate3d(0px, 70.4px, 0px) perspective(700px) rotateX(5.2deg)',
    })
    expectPaint(optionAt(hour, 7), {
      opacity: '0.82',
      filter: 'blur(0.49px)',
      transform: 'translate3d(0px, 114.4px, 0px) perspective(700px) rotateX(-7.8deg)',
    })

    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 94.4, timeStamp: 200 }))
  })
})

describe('ReminderTimeWheel wheel scrolling', () => {
  it('moves rows with the wheel and snaps after the idle timer', async () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    const event = wheelEvent(110)

    hour.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(updates).toEqual(['20:32'])
    expect(model.value).toBe('20:32')
    expectSelected(hour, 7)
    expectPaint(optionAt(hour, 6), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 66px, 0px) perspective(700px) rotateX(6.5deg)',
    })
    expectPaint(optionAt(hour, 7), {
      opacity: '0.85',
      filter: 'blur(0.39px)',
      transform: 'translate3d(0px, 110px, 0px) perspective(700px) rotateX(-6.5deg)',
    })
    expect(frames.size).toBe(0)

    await wait(SETTLE_WAIT_MS)
    expect(frames.size).toBe(1)

    stepFrames(0)
    stepFrames(1000)

    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 7), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 6), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expect(updates).toEqual(['20:32'])
  })

  it('clamps wheel movement on the period column', async () => {
    const { host, updates } = mountWheel('13:00')
    const period = listbox(host, 'Period')

    period.dispatchEvent(wheelEvent(-44))
    expect(updates).toEqual(['01:00'])
    period.dispatchEvent(wheelEvent(-88))
    expect(updates).toEqual(['01:00'])
    await nextTick()
    period.dispatchEvent(wheelEvent(44))
    expect(updates).toEqual(['01:00', '13:00'])
    period.dispatchEvent(wheelEvent(88))
    expect(updates).toEqual(['01:00', '13:00'])
    expectSelected(period, 1)
    expectPaint(optionAt(period, 1), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
  })
})

describe('ReminderTimeWheel animation lifecycle', () => {
  it('animates over rAF frames to the exact target without intermediate emits', () => {
    const { host, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    stubRect(hour)
    clickAt(hour, RECT_CENTER + ROW_HEIGHT)

    expect(updates).toEqual(['18:32'])
    expect(frames.size).toBe(1)

    stepFrames(1000)
    expect(frames.size).toBe(1)
    expectPaint(optionAt(hour, 5), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 132px, 0px) perspective(700px) rotateX(-13deg)',
    })

    stepFrames(1095)
    expect(frames.size).toBe(1)
    expectPaint(optionAt(hour, 5), {
      opacity: '0.96',
      filter: '',
      transform: 'translate3d(0px, 93.5px, 0px) perspective(700px) rotateX(-1.62deg)',
    })

    stepFrames(2000)
    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 5), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expectPaint(optionAt(hour, 4), {
      opacity: '0.7',
      filter: 'blur(0.94px)',
      transform: 'translate3d(0px, 44px, 0px) perspective(700px) rotateX(13deg)',
    })
    expect(updates).toEqual(['18:32'])
  })

  it('cancels a running animation when a pointer goes down and drags from there', () => {
    const { host, model, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    stubRect(hour)
    clickAt(hour, RECT_CENTER + ROW_HEIGHT)
    stepFrames(1000)
    stepFrames(1095)
    expectPaint(optionAt(hour, 5), {
      opacity: '0.96',
      filter: '',
      transform: 'translate3d(0px, 93.5px, 0px) perspective(700px) rotateX(-1.62deg)',
    })

    hour.dispatchEvent(pointerEvent('pointerdown', { clientY: 200, timeStamp: 2000 }))
    stepFrames(3000)

    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 5), {
      opacity: '0.96',
      filter: '',
      transform: 'translate3d(0px, 93.5px, 0px) perspective(700px) rotateX(-1.62deg)',
    })

    hour.dispatchEvent(pointerEvent('pointermove', { clientY: 156, timeStamp: 2016 }))

    expect(model.value).toBe('19:32')
    expect(updates).toEqual(['18:32', '19:32'])
    expectPaint(optionAt(hour, 6), {
      opacity: '0.96',
      filter: '',
      transform: 'translate3d(0px, 93.5px, 0px) perspective(700px) rotateX(-1.62deg)',
    })

    hour.dispatchEvent(pointerEvent('pointerup', { clientY: 156, timeStamp: 2200 }))
    expect(frames.size).toBe(1)
    stepFrames(0)
    stepFrames(1000)

    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 6), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
    expect(updates).toEqual(['18:32', '19:32'])
  })

  it('snaps to the target immediately when reduced motion is requested', () => {
    const { host, updates } = mountWheel('17:32')
    const hour = listbox(host, 'Hour')
    stubRect(hour)
    // SAFETY: the component reads only matches from the media query list.
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)

    clickAt(hour, RECT_CENTER + ROW_HEIGHT)

    expect(updates).toEqual(['18:32'])
    expect(frames.size).toBe(0)
    expectPaint(optionAt(hour, 5), {
      opacity: '1',
      filter: '',
      transform: 'translate3d(0px, 88px, 0px)',
    })
  })

  it('cancels the frame, clears the wheel timer and removes window listeners on unmount', async () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const removedWithCapture = (type: string): boolean =>
      removeSpy.mock.calls.some((call) => call[0] === type && call[2] === true)

    const animated = mountWheel('17:32')
    const hour = listbox(animated.host, 'Hour')
    stubRect(hour)
    clickAt(hour, RECT_CENTER + ROW_HEIGHT)
    expect(frames.size).toBe(1)

    disposeWheel(animated)

    expect(frames.size).toBe(0)
    expect(removedWithCapture('keydown')).toBe(true)
    expect(removedWithCapture('pointerdown')).toBe(true)
    expect(removedWithCapture('touchstart')).toBe(true)

    const timed = mountWheel('08:00')
    const minute = listbox(timed.host, 'Minute')
    minute.dispatchEvent(wheelEvent(11))
    expect(frames.size).toBe(0)

    disposeWheel(timed)
    await wait(SETTLE_WAIT_MS)
    expect(frames.size).toBe(0)
  })
})
