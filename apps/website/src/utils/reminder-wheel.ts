export const WHEEL_COPY_COUNT = 3
export const WHEEL_SINGLE_COPY_COUNT = 1
export const WHEEL_ROW_HEIGHT = 44

const RENDERED_VALUE_PATTERN = /^(\d+)-(\d+)$/
const ROTATION_PER_ROW_DEG = 13
const MAX_ROTATION_DEG = 26
const MAX_BLUR_PX = 2.4

export interface RenderedWheelValue {
  copy: number
  baseIndex: number
}

export interface RenderedWheelOption extends RenderedWheelValue {
  value: string
  renderedIndex: number
  isMiddle: boolean
}

export interface WheelRowStyle {
  opacity: number
  blur: number
  rotation: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function roundWheelValue(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

function isValidCount(value: number): boolean {
  return Number.isInteger(value) && value > 0
}

export function middleCopyFor(copyCount: number): number {
  return Math.floor(copyCount / 2)
}

export function encodeRenderedValue(copy: number, baseIndex: number): string {
  return `${copy}-${baseIndex}`
}

export function decodeRenderedValue(
  value: string,
  count: number,
  copyCount: number = WHEEL_COPY_COUNT,
): RenderedWheelValue | null {
  if (!isValidCount(count) || !isValidCount(copyCount)) return null
  const match = RENDERED_VALUE_PATTERN.exec(value)
  if (!match) return null
  const copyText = match[1]
  const baseText = match[2]
  if (copyText === undefined || baseText === undefined) return null
  const copy = Number(copyText)
  const baseIndex = Number(baseText)
  if (!Number.isSafeInteger(baseIndex) || baseIndex >= count) return null
  if (copy >= copyCount) return null
  if (encodeRenderedValue(copy, baseIndex) !== value) return null
  return { copy, baseIndex }
}

export function renderedIndexFor(baseIndex: number, copy: number, count: number): number {
  return copy * count + baseIndex
}

export function baseIndexFromRendered(count: number, renderedIndex: number): number {
  return ((renderedIndex % count) + count) % count
}

export function middleRenderedIndex(
  count: number,
  baseIndex: number,
  copyCount: number = WHEEL_COPY_COUNT,
): number {
  return renderedIndexFor(baseIndex, middleCopyFor(copyCount), count)
}

export function renderedWheelOptions(
  count: number,
  copyCount: number = WHEEL_COPY_COUNT,
): RenderedWheelOption[] {
  const options: RenderedWheelOption[] = []
  const middleCopy = middleCopyFor(copyCount)
  for (let copy = 0; copy < copyCount; copy += 1) {
    for (let baseIndex = 0; baseIndex < count; baseIndex += 1) {
      options.push({
        value: encodeRenderedValue(copy, baseIndex),
        copy,
        baseIndex,
        renderedIndex: renderedIndexFor(baseIndex, copy, count),
        isMiddle: copy === middleCopy,
      })
    }
  }
  return options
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
