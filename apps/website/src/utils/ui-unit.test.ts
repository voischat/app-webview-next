import { describe, expect, it } from 'vite-plus/test'
import { UI_UNIT, scaleCssLengths, uiScale } from './ui-unit'

function atOnePxUnit(value: string): string {
  let out = value.replaceAll(UI_UNIT, '1px')
  const FOLD = /calc\((-?\d*\.?\d+) \* 1px\)/g
  for (let prev = ''; prev !== out;) {
    prev = out
    out = out.replace(FOLD, (_, n: string) => `${n}px`)
  }
  return out
}

function toDesignPx(value: string): string {
  return value.replace(/(-?(?:\d+\.?\d*|\.\d+))rem(?!\w)/g, (_, n: string) => `${Number(n) * 18}px`)
}

describe('scaleCssLengths', () => {
  it('rewrites rem as design px times the unit (1rem = 18)', () => {
    expect(scaleCssLengths('2.75rem')).toBe('calc(49.5 * var(--ui-unit))')
    expect(scaleCssLengths('1rem')).toBe('calc(18 * var(--ui-unit))')
    expect(scaleCssLengths('0.875rem')).toBe('calc(15.75 * var(--ui-unit))')
    expect(scaleCssLengths('0.75rem 1.5rem')).toBe(
      'calc(13.5 * var(--ui-unit)) calc(27 * var(--ui-unit))',
    )
  })

  it('rewrites px values', () => {
    expect(scaleCssLengths('12px')).toBe('calc(12 * var(--ui-unit))')
    expect(scaleCssLengths('2px 2px 4px 0px')).toBe(
      'calc(2 * var(--ui-unit)) calc(2 * var(--ui-unit)) calc(4 * var(--ui-unit)) 0px',
    )
  })

  it('handles negatives and fractions', () => {
    expect(scaleCssLengths('-0.5rem')).toBe('calc(-9 * var(--ui-unit))')
    expect(scaleCssLengths('-1.5px')).toBe('calc(-1.5 * var(--ui-unit))')
    expect(scaleCssLengths('.5rem')).toBe('calc(9 * var(--ui-unit))')
  })

  it('rewrites lengths inside calc around protected env()', () => {
    expect(scaleCssLengths('calc(3.5rem + env(safe-area-inset-top,0px))')).toBe(
      'calc(calc(63 * var(--ui-unit)) + env(safe-area-inset-top,0px))',
    )
    expect(scaleCssLengths('calc(var(--keyboard-inset,0px) + 1rem)')).toBe(
      'calc(var(--keyboard-inset,0px) + calc(18 * var(--ui-unit)))',
    )
  })

  it('keeps 0px and 1px hairlines physical', () => {
    expect(scaleCssLengths('0px')).toBe('0px')
    expect(scaleCssLengths('1px')).toBe('1px')
    expect(scaleCssLengths('1px solid')).toBe('1px solid')
    expect(scaleCssLengths('-1px')).toBe('-1px')
    expect(scaleCssLengths('1rem')).toBe('calc(18 * var(--ui-unit))')
  })

  it('keeps sentinel lengths physical', () => {
    expect(scaleCssLengths('9999px')).toBe('9999px')
    expect(scaleCssLengths('-9999px')).toBe('-9999px')
    expect(scaleCssLengths('999px')).toBe('calc(999 * var(--ui-unit))')
  })

  it('skips quoted strings and url() data URIs', () => {
    const icon = "url(\"data:image/svg+xml,%3csvg width='10px' height='2rem'/%3e\")"
    expect(scaleCssLengths(icon)).toBe(icon)
    expect(scaleCssLengths('url("https://a.b/c.png") 1rem')).toBe(
      'url("https://a.b/c.png") calc(18 * var(--ui-unit))',
    )
    expect(scaleCssLengths('"10px"')).toBe('"10px"')
  })

  it('leaves non-length tokens untouched', () => {
    expect(scaleCssLengths('100%')).toBe('100%')
    expect(scaleCssLengths('calc(100% - 4px)')).toBe('calc(100% - calc(4 * var(--ui-unit)))')
    expect(scaleCssLengths('1em')).toBe('1em')
    expect(scaleCssLengths('10vw')).toBe('10vw')
    expect(scaleCssLengths('150ms')).toBe('150ms')
    expect(scaleCssLengths('10deg')).toBe('10deg')
    expect(scaleCssLengths('1fr')).toBe('1fr')
    expect(scaleCssLengths('0.97')).toBe('0.97')
    expect(scaleCssLengths('currentColor')).toBe('currentColor')
    expect(scaleCssLengths('var(--ease-out)')).toBe('var(--ease-out)')
    expect(scaleCssLengths('env(safe-area-inset-left,10px)')).toBe('env(safe-area-inset-left,10px)')
  })

  it('returns non-length values unchanged', () => {
    expect(scaleCssLengths('')).toBe('')
    expect(scaleCssLengths('bold')).toBe('bold')
    expect(scaleCssLengths('sans-serif')).toBe('sans-serif')
  })

  it('preserves the 375px equivalence: rewritten value at unit=1px equals the design-px original', () => {
    const samples = [
      '2.75rem',
      '-0.5rem',
      '0.875rem',
      '12px',
      '1px solid',
      '0px',
      '2px 2px 4px 0px',
      'calc(3.5rem + env(safe-area-inset-top,0px))',
      'calc(100% - 4px)',
      '9999px',
      '100%',
      '1em',
      '150ms',
      '0.97',
      'url("data:image/svg+xml,%3csvg width=\'10px\'/%3e")',
    ]
    for (const sample of samples) {
      expect(atOnePxUnit(scaleCssLengths(sample))).toBe(toDesignPx(sample))
    }
  })
})

describe('uiScale', () => {
  it('matches the CSS clamp band', () => {
    expect(uiScale(200)).toBe(320 / 375)
    expect(uiScale(320)).toBe(320 / 375)
    expect(uiScale(374.5)).toBeCloseTo(374.5 / 375, 12)
    expect(uiScale(375)).toBe(1)
    expect(uiScale(414)).toBeCloseTo(414 / 375, 12)
    expect(uiScale(440)).toBe(440 / 375)
    expect(uiScale(1280)).toBe(440 / 375)
  })

  it('is exactly 1 at the 375px reference width so scaled math matches physical math', () => {
    expect(63 * uiScale(375)).toBe(63)
  })

  it('falls back to the reference scale on non-finite or non-positive widths', () => {
    expect(uiScale(Number.NaN)).toBe(1)
    expect(uiScale(Number.POSITIVE_INFINITY)).toBe(1)
    expect(uiScale(0)).toBe(1)
    expect(uiScale(-100)).toBe(1)
  })
})
