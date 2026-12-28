export const UI_UNIT = 'var(--ui-unit)'

export const DRAWER_PEEK = 32

const REFERENCE_WIDTH = 375
const MIN_VIEWPORT_WIDTH = 320
const MAX_VIEWPORT_WIDTH = 440

const REM_DESIGN_PX = 18

const SENTINEL_LENGTH = 1000

const LENGTH_TOKEN = /(-?(?:\d+\.?\d*|\.\d+))(rem|px)(?!\w)/g
const PROTECTED_START = /(["']|url\(|env\()/g

export function uiScale(viewportWidth: number = window.innerWidth): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return 1
  if (viewportWidth <= MIN_VIEWPORT_WIDTH) return MIN_VIEWPORT_WIDTH / REFERENCE_WIDTH
  if (viewportWidth >= MAX_VIEWPORT_WIDTH) return MAX_VIEWPORT_WIDTH / REFERENCE_WIDTH
  return viewportWidth / REFERENCE_WIDTH
}

export function scaleCssLengths(value: string): string {
  if (!value.includes('rem') && !value.includes('px')) return value
  let out = ''
  let cursor = 0
  for (const match of value.matchAll(PROTECTED_START)) {
    const start = match.index
    if (start < cursor) continue
    out += replaceLengths(value.slice(cursor, start))
    const stop = protectedEnd(value, start, match[0])
    out += value.slice(start, stop)
    cursor = stop
  }
  out += replaceLengths(value.slice(cursor))
  return out
}

function protectedEnd(value: string, start: number, token: string): number {
  if (token === '"' || token === "'") {
    const end = value.indexOf(token, start + 1)
    return end === -1 ? value.length : end + 1
  }
  return skipBalanced(value, start + token.length - 1)
}

function skipBalanced(value: string, open: number): number {
  let depth = 0
  for (let i = open; i < value.length; i++) {
    if (value[i] === '(') depth += 1
    else if (value[i] === ')') {
      depth -= 1
      if (depth === 0) return i + 1
    }
  }
  return value.length
}

function replaceLengths(chunk: string): string {
  return chunk.replace(LENGTH_TOKEN, (token, num: string, unit: string) => {
    const n = Number(num)
    if (!Number.isFinite(n) || n === 0 || Math.abs(n) >= SENTINEL_LENGTH) return token
    if (unit === 'px' && Math.abs(n) === 1) return token
    const design = unit === 'rem' ? n * REM_DESIGN_PX : n
    return `calc(${formatNumber(design)} * ${UI_UNIT})`
  })
}

function formatNumber(n: number): string {
  return String(Math.round(n * 1e4) / 1e4)
}
