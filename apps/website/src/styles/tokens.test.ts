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
const INDEX_HTML = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8')

interface CssRule {
  selectors: string[]
  body: string
}

const CSS_RULES: CssRule[] = [...BASE_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: match[1]
    .split(',')
    .map((selector) => selector.trim().replace(/\s+/g, ' '))
    .filter(Boolean),
  body: match[2].replace(/\s+/g, ' ').trim(),
}))

function findRule(...selectors: string[]): CssRule {
  const wanted = [...selectors].sort().join('|')
  const found = CSS_RULES.find((entry) => [...entry.selectors].sort().join('|') === wanted)
  if (!found) throw new Error(`base.css has no rule for ${selectors.join(', ')}`)
  return found
}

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

describe('motion tokens and press feedback', () => {
  it('defines the shared easing tokens', () => {
    expect(LIGHT_TOKENS['--ease-out']).toBe('cubic-bezier(0.23, 1, 0.32, 1)')
    expect(LIGHT_TOKENS['--ease-in-out']).toBe('cubic-bezier(0.77, 0, 0.175, 1)')
    expect(LIGHT_TOKENS['--ease-drawer']).toBe('cubic-bezier(0.32, 0.72, 0, 1)')
  })

  it('defines press and press-tint shortcuts with reduced-motion neutralization', () => {
    expect(shortcut('press')).toBe(
      'transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    )
    expect(shortcut('press-tint')).toBe(
      'transition-[transform,color,background-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    )
  })

  it('gives pressable shortcuts the shared ease, press scale and reduced-motion opt-out', () => {
    for (const name of [
      'btn-primary',
      'btn-secondary',
      'btn-danger',
      'modal-action',
      'icon-button',
    ]) {
      const value = shortcut(name)
      expect(value).toContain('transition-[transform')
      expect(value).toContain('duration-150')
      expect(value).toContain('ease-[var(--ease-out)]')
      expect(value).toContain('active:scale-[0.97]')
      expect(value).toContain('motion-reduce:transition-none')
      expect(value).toContain('motion-reduce:active:scale-100')
    }

    const fab = shortcut('fab')
    expect(fab).toContain('transition-transform')
    expect(fab).toContain('duration-150')
    expect(fab).toContain('ease-[var(--ease-out)]')
    expect(fab).toContain('active:scale-[0.97]')
    expect(fab).toContain('motion-reduce:transition-none')

    const chip = shortcut('chip')
    expect(chip).toContain('transition-[transform,color,background-color]')
    expect(chip).toContain('duration-150')
    expect(chip).toContain('ease-[var(--ease-out)]')
    expect(chip).toContain('active:scale-[0.97]')
    expect(chip).toContain('motion-reduce:transition-none')
    expect(chip).toContain('motion-reduce:active:scale-100')
    expect(chip).not.toContain('transition-colors')

    const navItem = shortcut('nav-item')
    expect(navItem).toContain('transition-colors duration-150 ease-[var(--ease-out)]')
    expect(navItem).toContain('active:bg-surface-field')
    expect(navItem).toContain('motion-reduce:transition-none')
    expect(navItem).not.toContain('active:scale')

    const inputField = shortcut('input-field')
    expect(inputField).toContain('transition-opacity duration-150 ease-[var(--ease-out)]')
    expect(inputField).toContain('motion-reduce:transition-none')
  })

  it('keeps base.css within Chrome 70 CSS features', () => {
    expect(BASE_CSS).not.toMatch(
      /@starting-style|:has\(|:is\(|:where\(|@layer\b|aspect-ratio|\bdvh\b|\bsvh\b|\blvh\b/,
    )
  })
})

describe('mobile baseline and theme bootstrap', () => {
  it('lets the layout reach the safe areas on notched screens', () => {
    expect(INDEX_HTML).toContain('viewport-fit=cover')
  })

  it('offsets the fixed map viewport below the header and the top safe area', () => {
    expect(shortcut('map-viewport')).toContain('top-[calc(3.5rem+env(safe-area-inset-top,0px))]')
  })

  it('sizes pages from the measured app height instead of a bare 100vh', () => {
    expect(shortcut('page')).toContain('min-h-[var(--app-height)]')
    expect(shortcut('page')).not.toContain('min-h-screen')
    expect(findRule('html').body).toContain('--app-height: 100vh')
  })

  it('sets the default theme-color and pre-paints the stored dark class', () => {
    expect(INDEX_HTML).toContain('<meta name="theme-color" content="#f9fafb" />')
    expect(INDEX_HTML).toContain("getItem('vueuse-color-scheme')")
    expect(INDEX_HTML).toContain("matchMedia('(prefers-color-scheme: dark)')")
    expect(INDEX_HTML).toContain("classList.add('dark')")
  })

  it('removes the double-tap zoom delay and text selection on controls', () => {
    expect(findRule('button', 'a', "[role='button']").body).toContain('touch-action: manipulation')
    const controls = findRule('button', "[role='button']").body
    expect(controls).toContain('-webkit-user-select: none')
    expect(controls).toContain('user-select: none')
    expect(controls).toContain('-webkit-touch-callout: none')
    expect(findRule('html', 'body').body).not.toContain('user-select')
  })

  it('locks page overscroll and paints the surface behind the app', () => {
    const root = findRule('html', 'body').body
    expect(root).toContain('overscroll-behavior: none')
    expect(root).toContain('background-color: var(--color-surface)')
  })
})
