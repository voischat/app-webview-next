import fc from 'fast-check'
import { describe, expect, it } from 'vite-plus/test'
import {
  WHEEL_COPY_COUNT,
  WHEEL_SINGLE_COPY_COUNT,
  baseIndexFromRendered,
  decodeRenderedValue,
  encodeRenderedValue,
  middleCopyFor,
  middleRenderedIndex,
  renderedIndexFor,
  renderedWheelOptions,
  wheelRowStyle,
} from './reminder-wheel'

const COLUMN_COUNTS = [2, 12, 60] as const

const RENDERED_OPTION_CASES = [
  { count: 2, copyCount: WHEEL_SINGLE_COPY_COUNT, rows: 2 },
  { count: 12, copyCount: WHEEL_COPY_COUNT, rows: 36 },
  { count: 60, copyCount: WHEEL_COPY_COUNT, rows: 180 },
] as const

const INVALID_RENDERED_VALUES = [
  '',
  '1',
  '-1',
  '1-',
  'a-b',
  '3-0',
  '-1-0',
  '0--1',
  '1-2-3',
  '1-2.0',
  ' 1-2',
  '1-2 ',
  '01-2',
  '1-02',
  '0-2',
  '0-12',
] as const

const ROW_STYLE_CASES = [
  { offset: 0, opacity: 1, blur: 0, rotation: 0 },
  { offset: 1, opacity: 0.7, blur: 0.94, rotation: -13 },
  { offset: -1, opacity: 0.7, blur: 0.94, rotation: 13 },
  { offset: 2, opacity: 0.4, blur: 2.04, rotation: -26 },
  { offset: -2, opacity: 0.4, blur: 2.04, rotation: 26 },
  { offset: 3, opacity: 0.1, blur: 2.4, rotation: -26 },
  { offset: -3, opacity: 0.1, blur: 2.4, rotation: 26 },
  { offset: 4, opacity: 0, blur: 2.4, rotation: -26 },
  { offset: -4, opacity: 0, blur: 2.4, rotation: 26 },
] as const

const positiveCount = fc.integer({ min: 1, max: 120 })

const countAndRenderedIndex = positiveCount.chain((count) =>
  fc.tuple(fc.constant(count), fc.integer({ min: 0, max: count * WHEEL_COPY_COUNT - 1 })),
)

describe('rendered wheel values', () => {
  it('encodes and decodes every copy and base index', () => {
    for (const count of COLUMN_COUNTS) {
      for (let copy = 0; copy < WHEEL_COPY_COUNT; copy += 1) {
        for (let baseIndex = 0; baseIndex < count; baseIndex += 1) {
          const value = encodeRenderedValue(copy, baseIndex)
          expect(value).toBe(`${copy}-${baseIndex}`)
          expect(decodeRenderedValue(value, count)).toEqual({ copy, baseIndex })
        }
      }
    }
  })

  it.each(INVALID_RENDERED_VALUES)('rejects malformed or out-of-range value %j', (value) => {
    expect(decodeRenderedValue(value, 2)).toBeNull()
  })

  it.each([0, -1, 1.5])('rejects count %s', (count) => {
    expect(decodeRenderedValue('0-0', count)).toBeNull()
  })

  it.each([0, -1, 1.5])('rejects copyCount %s', (copyCount) => {
    expect(decodeRenderedValue('0-0', 2, copyCount)).toBeNull()
  })

  it('encodes and decodes the single-copy period column', () => {
    for (let baseIndex = 0; baseIndex < 2; baseIndex += 1) {
      const value = encodeRenderedValue(0, baseIndex)
      expect(decodeRenderedValue(value, 2, WHEEL_SINGLE_COPY_COUNT)).toEqual({
        copy: 0,
        baseIndex,
      })
      expect(
        decodeRenderedValue(encodeRenderedValue(1, baseIndex), 2, WHEEL_SINGLE_COPY_COUNT),
      ).toBeNull()
    }
  })

  it('rejects non-canonical leading-zero values even for larger counts', () => {
    expect(decodeRenderedValue('1-02', 60)).toBeNull()
    expect(decodeRenderedValue('01-2', 60)).toBeNull()
    expect(decodeRenderedValue('1-2', 60)).toEqual({ copy: 1, baseIndex: 2 })
  })

  it('round-trips encoded values for arbitrary counts', () => {
    fc.assert(
      fc.property(
        positiveCount,
        fc.integer({ min: 0, max: WHEEL_COPY_COUNT - 1 }),
        fc.integer({ min: 0, max: 119 }),
        (count, copy, rawBase) => {
          const baseIndex = rawBase % count
          expect(decodeRenderedValue(encodeRenderedValue(copy, baseIndex), count)).toEqual({
            copy,
            baseIndex,
          })
          expect(
            decodeRenderedValue(encodeRenderedValue(copy, baseIndex + count), count),
          ).toBeNull()
        },
      ),
    )
  })
})

describe('rendered wheel indices', () => {
  it.each(RENDERED_OPTION_CASES)(
    'renders $count options as $rows rows with only the middle copy exposed',
    ({ count, copyCount, rows }) => {
      const options = renderedWheelOptions(count, copyCount)
      const middleCopy = middleCopyFor(copyCount)

      expect(options).toHaveLength(rows)
      options.forEach((option, renderedIndex) => {
        expect(option.renderedIndex).toBe(renderedIndex)
        expect(option.copy).toBe(Math.floor(renderedIndex / count))
        expect(option.baseIndex).toBe(renderedIndex % count)
        expect(option.value).toBe(`${option.copy}-${option.baseIndex}`)
        expect(option.isMiddle).toBe(option.copy === middleCopy)
      })
    },
  )

  it('keeps the two-row period column in the single middle copy', () => {
    const options = renderedWheelOptions(2, WHEEL_SINGLE_COPY_COUNT)

    expect(options.map((option) => option.value)).toEqual(['0-0', '0-1'])
    expect(options.every((option) => option.isMiddle)).toBe(true)
    expect(middleCopyFor(WHEEL_SINGLE_COPY_COUNT)).toBe(0)
    expect(middleCopyFor(WHEEL_COPY_COUNT)).toBe(1)
  })

  it.each([
    { baseIndex: 0, copy: 0, count: 2, renderedIndex: 0 },
    { baseIndex: 1, copy: 0, count: 2, renderedIndex: 1 },
    { baseIndex: 1, copy: 1, count: 2, renderedIndex: 3 },
    { baseIndex: 4, copy: 1, count: 12, renderedIndex: 16 },
    { baseIndex: 59, copy: 2, count: 60, renderedIndex: 179 },
  ])(
    'maps base $baseIndex copy $copy of $count to rendered index $renderedIndex',
    ({ baseIndex, copy, count, renderedIndex }) => {
      expect(renderedIndexFor(baseIndex, copy, count)).toBe(renderedIndex)
      expect(baseIndexFromRendered(count, renderedIndex)).toBe(baseIndex)
    },
  )

  it('wraps rendered indices to the logical range with mathematical modulo', () => {
    fc.assert(
      fc.property(countAndRenderedIndex, ([count, renderedIndex]) => {
        const expected = ((renderedIndex % count) + count) % count
        expect(baseIndexFromRendered(count, renderedIndex)).toBe(expected)
      }),
    )
  })

  it('wraps negative rendered indices as well', () => {
    expect(baseIndexFromRendered(12, -1)).toBe(11)
    expect(baseIndexFromRendered(12, -13)).toBe(11)
  })

  it('round-trips renderedIndexFor and baseIndexFromRendered', () => {
    fc.assert(
      fc.property(
        positiveCount,
        fc.integer({ min: 0, max: WHEEL_COPY_COUNT - 1 }),
        fc.integer({ min: 0, max: 119 }),
        (count, copy, rawBase) => {
          const baseIndex = rawBase % count
          const renderedIndex = renderedIndexFor(baseIndex, copy, count)

          expect(renderedIndex).toBe(copy * count + baseIndex)
          expect(baseIndexFromRendered(count, renderedIndex)).toBe(baseIndex)
          expect(Math.floor(renderedIndex / count)).toBe(copy)
        },
      ),
    )
  })

  it('keeps every middle-copy option inside the middle copy', () => {
    fc.assert(
      fc.property(
        positiveCount,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 119 }),
        (count, copyCount, rawBase) => {
          const baseIndex = rawBase % count
          const middleCopy = middleCopyFor(copyCount)
          const middle = middleRenderedIndex(count, baseIndex, copyCount)

          expect(middle).toBe(middleCopy * count + baseIndex)
          expect(Math.floor(middle / count)).toBe(middleCopy)
          expect(baseIndexFromRendered(count, middle)).toBe(baseIndex)
          expect(middle).toBeGreaterThanOrEqual(middleCopy * count)
          expect(middle).toBeLessThan((middleCopy + 1) * count)
          expect(
            decodeRenderedValue(encodeRenderedValue(middleCopy, baseIndex), count, copyCount),
          ).toEqual({ copy: middleCopy, baseIndex })
        },
      ),
    )
  })
})

describe('wheel row style', () => {
  it.each(ROW_STYLE_CASES)(
    'styles a row $offset away from the center',
    ({ offset, opacity, blur, rotation }) => {
      expect(wheelRowStyle(offset)).toEqual({ opacity, blur, rotation })
    },
  )

  it('is symmetric around the center and flips the tilt', () => {
    fc.assert(
      fc.property(fc.double({ min: -6, max: 6, noNaN: true }), (offset) => {
        const forward = wheelRowStyle(offset)
        const backward = wheelRowStyle(-offset)

        expect(backward.opacity).toBe(forward.opacity)
        expect(backward.blur).toBe(forward.blur)
        expect(backward.rotation).toBe(forward.rotation === 0 ? 0 : -forward.rotation)
      }),
    )
  })

  it('fades rows monotonically as they move away from the center', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 6, noNaN: true }),
        fc.double({ min: 0, max: 6, noNaN: true }),
        (first, second) => {
          const near = Math.min(first, second)
          const far = Math.max(first, second)

          expect(wheelRowStyle(near).opacity).toBeGreaterThanOrEqual(wheelRowStyle(far).opacity)
        },
      ),
    )
  })

  it('clamps blur, rotation and opacity and tilts opposite the offset', () => {
    fc.assert(
      fc.property(fc.double({ min: -1000, max: 1000, noNaN: true }), (offset) => {
        const style = wheelRowStyle(offset)

        expect(style.opacity).toBeGreaterThanOrEqual(0)
        expect(style.opacity).toBeLessThanOrEqual(1)
        expect(style.blur).toBeGreaterThanOrEqual(0)
        expect(style.blur).toBeLessThanOrEqual(2.4)
        expect(style.rotation).toBeGreaterThanOrEqual(-26)
        expect(style.rotation).toBeLessThanOrEqual(26)
        if (Math.abs(offset) >= 0.01) {
          expect(Math.sign(style.rotation)).toBe(-Math.sign(offset))
        }
      }),
    )
  })

  it('reaches zero opacity beyond the visible band', () => {
    fc.assert(
      fc.property(fc.double({ min: -1000, max: 1000, noNaN: true }), (offset) => {
        const style = wheelRowStyle(offset)

        if (Math.abs(offset) <= 3) expect(style.opacity).toBeGreaterThan(0)
        if (Math.abs(offset) >= 4) expect(style.opacity).toBe(0)
      }),
    )
  })
})
