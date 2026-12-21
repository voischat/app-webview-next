import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const MIN_UI_CONTRAST = 3

const BASE_CSS = readFileSync(fileURLToPath(new URL('./base.css', import.meta.url)), 'utf8')
const UNO_CONFIG = readFileSync(
  fileURLToPath(new URL('../../uno.config.ts', import.meta.url)),
  'utf8',
)
const SEARCH_FIELD = readFileSync(
  fileURLToPath(new URL('../components/SearchField.vue', import.meta.url)),
  'utf8',
)

function readBlockTokens(selector: string): Record<string, string> {
  const start = BASE_CSS.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`base.css has no ${selector} block`)
  const end = BASE_CSS.indexOf('}', start)
  return Object.fromEntries(
    [...BASE_CSS.slice(start, end).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [
      `--${match[1]}`,
      match[2].trim(),
    ]),
  )
}

const LIGHT_TOKENS = readBlockTokens(':root')
const DARK_TOKENS = { ...LIGHT_TOKENS, ...readBlockTokens('.dark') }

function resolveToken(tokens: Record<string, string>, name: string): string {
  const value = tokens[name]
  if (value === undefined) throw new Error(`base.css is missing ${name}`)
  const reference = /^var\((--[\w-]+)\)$/.exec(value)
  return reference ? resolveToken(tokens, reference[1]) : value
}

function shortcut(name: string): string {
  const match = new RegExp(`['"]?${name}['"]?:\\s*'([^']+)'`).exec(UNO_CONFIG)
  if (match === null) throw new Error(`uno.config.ts is missing the ${name} shortcut`)
  return match[1]
}

function parseHex(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (match === null) throw new Error(`expected a #rrggbb color, got ${hex}`)
  const raw = match[1]
  return [
    Number.parseInt(raw.slice(0, 2), 16) / 255,
    Number.parseInt(raw.slice(2, 4), 16) / 255,
    Number.parseInt(raw.slice(4, 6), 16) / 255,
  ]
}

function linearize(channel: number): number {
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(hex: string): number {
  const [red, green, blue] = parseHex(hex)
  return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue)
}

function contrastRatio(foreground: string, background: string): number {
  const brighter = Math.max(relativeLuminance(foreground), relativeLuminance(background))
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background))
  return (brighter + 0.05) / (darker + 0.05)
}

function tokenContrast(
  tokens: Record<string, string>,
  foreground: string,
  background: string,
): number {
  return contrastRatio(resolveToken(tokens, foreground), resolveToken(tokens, background))
}

describe('disabled primary button contrast', () => {
  it('keeps the light-theme disabled label above the 3:1 UI floor', () => {
    expect(
      tokenContrast(LIGHT_TOKENS, '--color-primary-disabled-text', '--color-primary-disabled'),
    ).toBeGreaterThanOrEqual(MIN_UI_CONTRAST)
  })

  it('keeps the dark-theme disabled label above the 3:1 UI floor', () => {
    expect(
      tokenContrast(DARK_TOKENS, '--color-primary-disabled-text', '--color-primary-disabled'),
    ).toBeGreaterThanOrEqual(MIN_UI_CONTRAST)
  })

  it('paints disabled primary buttons from the token pair instead of half opacity', () => {
    expect(UNO_CONFIG).toContain(`'primary-disabled': 'var(--color-primary-disabled)'`)
    expect(UNO_CONFIG).toContain(`'primary-disabled-text': 'var(--color-primary-disabled-text)'`)
    for (const name of ['btn-primary', 'modal-action']) {
      const value = shortcut(name)
      expect(value).toContain('disabled:bg-primary-disabled')
      expect(value).toContain('disabled:text-primary-disabled-text')
      expect(value).not.toContain('disabled:opacity-50')
    }
    expect(SEARCH_FIELD).toContain('disabled:bg-primary-disabled')
    expect(SEARCH_FIELD).toContain('disabled:text-primary-disabled-text')
    expect(SEARCH_FIELD).not.toContain('disabled:opacity-50')
  })
})

describe('elevated surface boundary contrast', () => {
  it('keeps the light-theme boundary above the 3:1 UI floor against the page surface', () => {
    expect(
      tokenContrast(LIGHT_TOKENS, '--color-surface-border', '--color-surface'),
    ).toBeGreaterThanOrEqual(MIN_UI_CONTRAST)
  })

  it('keeps the light-theme boundary above the 3:1 UI floor against the elevated surface', () => {
    expect(
      tokenContrast(LIGHT_TOKENS, '--color-surface-border', '--color-surface-elevated'),
    ).toBeGreaterThanOrEqual(MIN_UI_CONTRAST)
  })

  it('keeps the light-theme boundary above the 3:1 UI floor against the field surface', () => {
    expect(
      tokenContrast(LIGHT_TOKENS, '--color-surface-border', '--color-surface-field'),
    ).toBeGreaterThanOrEqual(MIN_UI_CONTRAST)
  })

  it('keeps the dark-theme boundary clearer than the bare surface step, not the 3:1 floor', () => {
    const boundary = tokenContrast(
      DARK_TOKENS,
      '--color-surface-border',
      '--color-surface-elevated',
    )
    const bareStep = tokenContrast(DARK_TOKENS, '--color-surface', '--color-surface-elevated')
    expect(boundary).toBeGreaterThan(bareStep)
  })

  it('draws the boundary on every elevated shortcut', () => {
    expect(UNO_CONFIG).toContain(`'surface-border': 'var(--color-surface-border)'`)
    for (const name of ['panel', 'card', 'nav-item', 'btn-secondary', 'btn-danger', 'bottom-bar']) {
      expect(shortcut(name)).toContain('border-surface-border')
    }
    expect(shortcut('bottom-bar')).toContain('border-t')
  })

  it('draws the boundary around form inputs', () => {
    expect(shortcut('input-field')).toContain('!border !border-solid !border-surface-border')
    expect(shortcut('input-field')).toContain('bg-surface-input')
    expect(SEARCH_FIELD).toContain('!border !border-solid !border-surface-border')
  })
})
