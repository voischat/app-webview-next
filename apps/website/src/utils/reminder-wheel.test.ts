import fc from 'fast-check'
import { describe, expect, it } from 'vite-plus/test'
import {
  WHEEL_ROW_HEIGHT,
  createVelocityTracker,
  nearestWheelPosition,
  projectWheelTarget,
  wheelOffset,
  wheelRowStyle,
  wrapWheelIndex,
} from './reminder-wheel'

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

const PROJECTION_FACTOR = 0.998 / (1 - 0.998)

describe('wrapWheelIndex', () => {
  it('wraps positive and negative integers into the count range', () => {
    expect(wrapWheelIndex(0, 12)).toBe(0)
    expect(wrapWheelIndex(11, 12)).toBe(11)
    expect(wrapWheelIndex(12, 12)).toBe(0)
    expect(wrapWheelIndex(13, 12)).toBe(1)
    expect(wrapWheelIndex(-1, 12)).toBe(11)
    expect(wrapWheelIndex(-12, 12)).toBe(0)
    expect(wrapWheelIndex(-13, 12)).toBe(11)
    expect(wrapWheelIndex(-1, 2)).toBe(1)
  })

  it('wraps fractional indices', () => {
    expect(wrapWheelIndex(-0.25, 12)).toBeCloseTo(11.75, 9)
    expect(wrapWheelIndex(12.5, 12)).toBeCloseTo(0.5, 9)
  })

  it('keeps results within the count range and repeats every count', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: 1, max: 120 }),
        (index, count) => {
          const wrapped = wrapWheelIndex(index, count)

          expect(wrapped).toBeGreaterThanOrEqual(0)
          expect(wrapped).toBeLessThan(count)
          expect(wrapWheelIndex(index + count, count)).toBe(wrapped)
          expect(wrapWheelIndex(index - count, count)).toBe(wrapped)
        },
      ),
    )
  })
})

describe('wheelOffset', () => {
  it('is zero when the index equals an integer position', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -120, max: 120 }),
        fc.integer({ min: 1, max: 60 }),
        fc.boolean(),
        (position, count, cyclic) => {
          expect(wheelOffset(position, position, count, cyclic)).toBe(0)
        },
      ),
    )
  })

  it('returns index minus position for non-cyclic columns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (index, position) => {
          expect(wheelOffset(index, position, 2, false)).toBe(index - position)
        },
      ),
    )
  })

  it('is periodic in the index for cyclic columns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -120, max: 120 }),
        fc.double({ min: -120, max: 120, noNaN: true }),
        fc.integer({ min: 1, max: 60 }),
        (index, position, count) => {
          const offset = wheelOffset(index, position, count, true)
          const shifted = wheelOffset(index + count, position, count, true)

          expect(Math.abs(offset - shifted)).toBeLessThan(1e-9)
        },
      ),
    )
  })

  it('stays within half the count on either side for cyclic columns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -120, max: 120 }),
        fc.double({ min: -120, max: 120, noNaN: true }),
        fc.integer({ min: 1, max: 60 }),
        (index, position, count) => {
          expect(Math.abs(wheelOffset(index, position, count, true))).toBeLessThanOrEqual(
            count / 2 + 1e-9,
          )
        },
      ),
    )
  })

  it('uses the shortest signed distance around a fractional position', () => {
    expect(wheelOffset(5, 4.6, 12, true)).toBeCloseTo(0.4, 9)
    expect(wheelOffset(0, 11.8, 12, true)).toBeCloseTo(0.2, 9)
    expect(wheelOffset(11, 0.2, 12, true)).toBeCloseTo(-1.2, 9)
    expect(wheelOffset(0, 59.5, 60, true)).toBeCloseTo(0.5, 9)
  })
})

describe('nearestWheelPosition', () => {
  it('lands on the logical index and moves at most half the count for cyclic columns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -120, max: 120 }),
        fc.integer({ min: 0, max: 59 }),
        fc.integer({ min: 1, max: 60 }),
        (from, logicalIndex, count) => {
          const nearest = nearestWheelPosition(from, logicalIndex, count, true)

          expect(wrapWheelIndex(nearest, count)).toBe(wrapWheelIndex(logicalIndex, count))
          expect(Math.abs(nearest - from)).toBeLessThanOrEqual(count / 2)
          expect(Number.isInteger(nearest)).toBe(true)
        },
      ),
    )
  })

  it('handles fractional starting positions around the wrap point', () => {
    expect(nearestWheelPosition(11.8, 0, 12, true)).toBeCloseTo(12, 9)
    expect(nearestWheelPosition(0.2, 11, 12, true)).toBeCloseTo(-1, 9)
    expect(nearestWheelPosition(4.6, 5, 12, true)).toBeCloseTo(5, 9)
    expect(nearestWheelPosition(4.6, 0, 12, true)).toBeCloseTo(0, 9)
  })

  it('clamps to the logical range for non-cyclic columns', () => {
    expect(nearestWheelPosition(1, 0, 2, false)).toBe(0)
    expect(nearestWheelPosition(0, 1, 2, false)).toBe(1)
    expect(nearestWheelPosition(0.4, 5, 2, false)).toBe(1)
    expect(nearestWheelPosition(0.4, -3, 2, false)).toBe(0)
  })
})

describe('velocity tracker', () => {
  it('returns the slope of a linear series', () => {
    fc.assert(
      fc.property(fc.double({ min: -8, max: 8, noNaN: true }), (slope) => {
        const tracker = createVelocityTracker()
        for (const time of [0, 16, 32, 48, 64]) {
          tracker.add(time, 100 + slope * time)
        }

        expect(tracker.velocity(64)).toBeCloseTo(slope, 6)
      }),
    )
  })

  it('returns the linear slope for two or three samples', () => {
    const tracker = createVelocityTracker()
    tracker.add(10, 0)
    tracker.add(20, 30)

    expect(tracker.velocity(20)).toBeCloseTo(3, 9)
  })

  it('returns zero with missing or stale samples', () => {
    const tracker = createVelocityTracker()
    expect(tracker.velocity(100)).toBe(0)

    tracker.add(0, 0)
    expect(tracker.velocity(0)).toBe(0)
    tracker.add(16, 32)

    expect(tracker.velocity(16)).toBeCloseTo(2, 9)
    expect(tracker.velocity(56)).toBeCloseTo(2, 9)
    expect(tracker.velocity(57)).toBe(0)
  })

  it('returns zero once the newest sample is older than the stale horizon', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -8, max: 8, noNaN: true }),
        fc.double({ min: 41, max: 200, noNaN: true }),
        (slope, age) => {
          const tracker = createVelocityTracker()
          tracker.add(0, 0)
          tracker.add(16, slope * 16)

          expect(tracker.velocity(16 + age)).toBe(0)
        },
      ),
    )
  })

  it('clamps the reported speed to 8 px/ms', () => {
    const fast = createVelocityTracker()
    fast.add(0, 0)
    fast.add(10, 200)
    expect(fast.velocity(10)).toBe(8)

    const backward = createVelocityTracker()
    backward.add(0, 0)
    backward.add(10, -200)
    expect(backward.velocity(10)).toBe(-8)
  })

  it('ignores samples outside the 70 ms horizon', () => {
    const tracker = createVelocityTracker()
    tracker.add(0, 0)
    tracker.add(100, 100)

    expect(tracker.velocity(100)).toBe(0)
  })

  it('ignores samples that do not advance in time', () => {
    const tracker = createVelocityTracker()
    tracker.add(10, 0)
    tracker.add(5, 500)
    tracker.add(10, 500)
    tracker.add(20, 10)

    expect(tracker.velocity(20)).toBeCloseTo(1, 9)
  })

  it('resets all samples', () => {
    const tracker = createVelocityTracker()
    tracker.add(0, 0)
    tracker.add(16, 16)
    expect(tracker.velocity(16)).toBeCloseTo(1, 9)

    tracker.reset()
    expect(tracker.velocity(16)).toBe(0)

    tracker.add(32, 0)
    expect(tracker.velocity(32)).toBe(0)
  })
})

describe('projectWheelTarget', () => {
  it('returns the rounded position for zero velocity', () => {
    expect(projectWheelTarget(10.4, 0, WHEEL_ROW_HEIGHT, 60, true)).toBe(10)
    expect(projectWheelTarget(10.6, 0, WHEEL_ROW_HEIGHT, 60, true)).toBe(11)
  })

  it('projects forward for an upward flick and backward for a downward one', () => {
    const upward = projectWheelTarget(10, -2, WHEEL_ROW_HEIGHT, 60, true)
    const downward = projectWheelTarget(10, 2, WHEEL_ROW_HEIGHT, 60, true)

    expect(upward).toBe(Math.round(10 + (2 / WHEEL_ROW_HEIGHT) * PROJECTION_FACTOR))
    expect(downward).toBe(Math.round(10 - (2 / WHEEL_ROW_HEIGHT) * PROJECTION_FACTOR))
    expect(upward).toBeGreaterThan(10)
    expect(downward).toBeLessThan(10)
  })

  it('respects a custom deceleration rate', () => {
    expect(projectWheelTarget(10, -44, WHEEL_ROW_HEIGHT, 60, true, 0.5)).toBe(11)
    expect(projectWheelTarget(10, 44, WHEEL_ROW_HEIGHT, 60, true, 0.5)).toBe(9)
  })

  it('clamps non-cyclic targets to the available rows', () => {
    expect(projectWheelTarget(1, -8, WHEEL_ROW_HEIGHT, 2, false)).toBe(1)
    expect(projectWheelTarget(0, 8, WHEEL_ROW_HEIGHT, 2, false)).toBe(0)
    expect(projectWheelTarget(1.6, 0, WHEEL_ROW_HEIGHT, 2, false)).toBe(1)
    expect(projectWheelTarget(0.4, 0, WHEEL_ROW_HEIGHT, 2, false)).toBe(0)
  })

  it('leaves cyclic targets unbounded', () => {
    const forward = projectWheelTarget(59, -8, WHEEL_ROW_HEIGHT, 60, true)
    const backward = projectWheelTarget(0, 8, WHEEL_ROW_HEIGHT, 60, true)

    expect(forward).toBe(Math.round(59 + (8 / WHEEL_ROW_HEIGHT) * PROJECTION_FACTOR))
    expect(backward).toBe(Math.round(-(8 / WHEEL_ROW_HEIGHT) * PROJECTION_FACTOR))
    expect(forward).toBeGreaterThan(59)
    expect(backward).toBeLessThan(0)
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
