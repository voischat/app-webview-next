export const WHEEL_ROW_HEIGHT = 44

const ROTATION_PER_ROW_DEG = 13
const MAX_ROTATION_DEG = 26
const MAX_BLUR_PX = 2.4
const VELOCITY_HORIZON_MS = 70
const VELOCITY_STALE_AFTER_MS = 40
const VELOCITY_MAX_SPEED = 8
const VELOCITY_CAPACITY = 20
const DECELERATION_RATE = 0.998

export interface WheelRowStyle {
  opacity: number
  blur: number
  rotation: number
}

export interface VelocityTracker {
  add(time: number, position: number): void
  velocity(now: number): number
  reset(): void
}

interface VelocitySample {
  time: number
  position: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function roundWheelValue(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

export function wrapWheelIndex(index: number, count: number): number {
  return ((index % count) + count) % count
}

export function wheelOffset(
  index: number,
  position: number,
  count: number,
  cyclic: boolean,
): number {
  if (!cyclic) return index - position
  const offset = wrapWheelIndex(index - position, count)
  return offset > count / 2 ? offset - count : offset
}

export function nearestWheelPosition(
  from: number,
  logicalIndex: number,
  count: number,
  cyclic: boolean,
): number {
  if (cyclic) return from + wheelOffset(logicalIndex, from, count, true)
  return clamp(logicalIndex, 0, count - 1)
}

function linearSlope(samples: readonly VelocitySample[]): number {
  const count = samples.length
  let meanTime = 0
  let meanPosition = 0
  for (const sample of samples) {
    meanTime += sample.time / count
    meanPosition += sample.position / count
  }
  let covariance = 0
  let variance = 0
  for (const sample of samples) {
    const delta = sample.time - meanTime
    covariance += delta * (sample.position - meanPosition)
    variance += delta * delta
  }
  return variance > 0 ? covariance / variance : 0
}

function leastSquaresVelocity(samples: readonly VelocitySample[]): number {
  const count = samples.length
  if (count < 2) return 0
  if (count < 4) return linearSlope(samples)
  const newest = samples[count - 1]
  if (!newest) return 0
  let s0 = 0
  let s1 = 0
  let s2 = 0
  let s3 = 0
  let s4 = 0
  let x0 = 0
  let x1 = 0
  let x2 = 0
  for (const sample of samples) {
    const t = sample.time - newest.time
    const x = sample.position
    const t2 = t * t
    s0 += 1
    s1 += t
    s2 += t2
    s3 += t2 * t
    s4 += t2 * t2
    x0 += x
    x1 += x * t
    x2 += x * t2
  }
  const determinant = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2)
  if (Math.abs(determinant) < 1e-9) return linearSlope(samples)
  const numerator = s0 * (x1 * s4 - s3 * x2) - x0 * (s1 * s4 - s3 * s2) + s2 * (s1 * x2 - x1 * s2)
  return numerator / determinant
}

export function createVelocityTracker(): VelocityTracker {
  const samples: VelocitySample[] = []

  function add(time: number, position: number): void {
    const newest = samples[samples.length - 1]
    if (newest && time <= newest.time) return
    samples.push({ time, position })
    if (samples.length > VELOCITY_CAPACITY) samples.shift()
  }

  function velocity(now: number): number {
    const newest = samples[samples.length - 1]
    if (!newest || samples.length < 2) return 0
    if (now - newest.time > VELOCITY_STALE_AFTER_MS) return 0
    const recent = samples.filter((sample) => newest.time - sample.time <= VELOCITY_HORIZON_MS)
    const fitted = leastSquaresVelocity(recent)
    return clamp(fitted, -VELOCITY_MAX_SPEED, VELOCITY_MAX_SPEED)
  }

  function reset(): void {
    samples.length = 0
  }

  return { add, velocity, reset }
}

export function projectWheelTarget(
  position: number,
  velocityPxPerMs: number,
  rowHeight: number,
  count: number,
  cyclic: boolean,
  decelerationRate = DECELERATION_RATE,
): number {
  const rowVelocity = -velocityPxPerMs / rowHeight
  const projected = position + (rowVelocity * decelerationRate) / (1 - decelerationRate)
  const target = Math.round(projected)
  return cyclic ? target : clamp(target, 0, count - 1)
}

export function wheelRowStyle(offset: number): WheelRowStyle {
  const distance = Math.abs(offset)
  const opacity = roundWheelValue(clamp(1 - distance * 0.3, 0, 1))
  const blur = roundWheelValue(clamp((distance - 0.15) * 1.1, 0, MAX_BLUR_PX))
  const rotation = roundWheelValue(
    clamp(-offset * ROTATION_PER_ROW_DEG, -MAX_ROTATION_DEG, MAX_ROTATION_DEG),
  )
  return { opacity, blur, rotation }
}
