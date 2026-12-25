import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const BASE_CSS = readFileSync(fileURLToPath(new URL('./base.css', import.meta.url)), 'utf8')
const SDK_ROOT = dirname(createRequire(import.meta.url).resolve('@ui-sdk/core/package.json'))
const PRESENCE_SOURCE = readFileSync(join(SDK_ROOT, 'dist/foundation/motion/presence.js'), 'utf8')
const TOAST_API_SOURCE = readFileSync(join(SDK_ROOT, 'dist/components/toast/toast-api.js'), 'utf8')

interface CssRule {
  selectors: string[]
  body: string
  start: number
}

function cssRules(source: string): CssRule[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: match[1]
      .split(',')
      .map((selector) => selector.trim().replace(/\s+/g, ' '))
      .filter(Boolean),
    body: match[2].replace(/\s+/g, ' ').trim(),
    start: match.index ?? 0,
  }))
}

function blockAfter(source: string, marker: string): string {
  const start = source.indexOf(marker)
  if (start === -1) throw new Error(`base.css is missing ${marker}`)
  const open = source.indexOf('{', start)
  let depth = 0
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') depth -= 1
    if (depth === 0) return source.slice(open + 1, index)
  }
  throw new Error(`base.css has an unclosed ${marker} block`)
}

function findRule(rules: CssRule[], ...selectors: string[]): CssRule {
  const wanted = [...selectors].sort().join('|')
  const found = rules.find((entry) => [...entry.selectors].sort().join('|') === wanted)
  if (!found) throw new Error(`base.css has no rule for ${selectors.join(', ')}`)
  return found
}

const RULES = cssRules(BASE_CSS)
const REDUCED_MOTION = cssRules(blockAfter(BASE_CSS, '@media (prefers-reduced-motion: reduce)'))

describe('BaseDrawer sheet transitions', () => {
  it('moves the sheet enter and leave rules into base.css with the motion tokens', () => {
    expect(findRule(RULES, '.sheet-enter-active').body).toContain(
      'transition: transform 320ms var(--ease-drawer)',
    )
    expect(findRule(RULES, '.sheet-leave-active').body).toContain(
      'transition: transform 180ms var(--ease-out)',
    )
    expect(
      findRule(RULES, '.sheet-enter-from:not(.base-drawer-collapsed):not(.base-drawer-hidden)')
        .body,
    ).toContain('transform: translateY(100%)')
    expect(
      findRule(RULES, '.sheet-leave-to:not(.base-drawer-hidden):not(.sheet-enter-from)').body,
    ).toContain('transform: translateY(100%)')
  })
})

describe('SDK presence motion', () => {
  it('fades dialog and drawer backdrops in and out with a faster exit', () => {
    const backdrop = findRule(
      RULES,
      "[data-slot='dialog-backdrop']",
      "[data-slot='drawer-backdrop']",
    )
    expect(backdrop.body).toContain('transition: opacity 200ms var(--ease-out)')
    const hidden = findRule(
      RULES,
      "[data-slot='dialog-backdrop'][data-starting-style]",
      "[data-slot='dialog-backdrop'][data-ending-style]",
      "[data-slot='drawer-backdrop'][data-starting-style]",
      "[data-slot='drawer-backdrop'][data-ending-style]",
    )
    expect(hidden.body).toContain('opacity: 0')
    const exit = findRule(
      RULES,
      "[data-slot='dialog-backdrop'][data-ending-style]",
      "[data-slot='drawer-backdrop'][data-ending-style]",
    )
    expect(exit.body).toContain('transition-duration: 150ms')
  })

  it('scales dialog content on enter and exits faster', () => {
    expect(findRule(RULES, "[data-slot='dialog-content']").body).toContain(
      'transition: opacity 200ms var(--ease-out), transform 200ms var(--ease-out)',
    )
    const hidden = findRule(
      RULES,
      "[data-slot='dialog-content'][data-starting-style]",
      "[data-slot='dialog-content'][data-ending-style]",
    )
    expect(hidden.body).toContain('opacity: 0')
    expect(hidden.body).toContain('transform: scale(0.96)')
    expect(findRule(RULES, "[data-slot='dialog-content'][data-ending-style]").body).toContain(
      'transition-duration: 150ms',
    )
  })

  it('slides drawer content and stops its transition while swiping', () => {
    expect(findRule(RULES, "[data-slot='drawer-content']").body).toContain(
      'transition: transform 320ms var(--ease-drawer), opacity 200ms var(--ease-out)',
    )
    expect(findRule(RULES, "[data-slot='drawer-content'][data-swiping]").body).toContain(
      'transition: none',
    )
    const hidden = findRule(
      RULES,
      "[data-slot='drawer-content'][data-starting-style]",
      "[data-slot='drawer-content'][data-ending-style]",
    )
    expect(hidden.body).toContain('opacity: 0')
    expect(hidden.body).toContain('transform: translateY(100%)')
    const exit = findRule(RULES, "[data-slot='drawer-content'][data-ending-style]")
    expect(exit.body).toContain(
      'transition: transform 200ms var(--ease-out), opacity 150ms var(--ease-out)',
    )
    const swiping = findRule(RULES, "[data-slot='drawer-content'][data-swiping]")
    expect(swiping.start).toBeGreaterThan(exit.start)
  })

  it('tracks toast swipe offsets and transitions toasts in and out', () => {
    const pill = findRule(RULES, '.toast-pill').body
    expect(pill).toContain('transition: transform 400ms ease, opacity 400ms ease')
    expect(pill).toContain(
      'transform: translate(var(--toast-swipe-x, 0px), var(--toast-swipe-y, 0px))',
    )
    expect(findRule(RULES, '.toast-pill[data-swiping]').body).toContain('transition: none')
    const hidden = findRule(
      RULES,
      '.toast-pill[data-starting-style]',
      '.toast-pill[data-ending-style]',
    )
    expect(hidden.body).toContain('opacity: 0')
    expect(hidden.body).toContain('transform: translateY(100%)')
  })
})

describe('prefers-reduced-motion', () => {
  it('replaces sheet movement with an opacity fade', () => {
    expect(findRule(REDUCED_MOTION, '.sheet-enter-active', '.sheet-leave-active').body).toContain(
      'transition: opacity 200ms ease',
    )
    const hidden = findRule(
      REDUCED_MOTION,
      '.sheet-enter-from:not(.base-drawer-collapsed):not(.base-drawer-hidden)',
      '.sheet-leave-to:not(.base-drawer-hidden):not(.sheet-enter-from)',
    )
    expect(hidden.body).toContain('transform: none')
    expect(hidden.body).toContain('opacity: 0')
  })

  it('keeps opacity transitions but drops transform movement for SDK surfaces', () => {
    expect(findRule(REDUCED_MOTION, "[data-slot='dialog-content']").body).toContain(
      'transition: opacity 200ms var(--ease-out)',
    )
    expect(
      findRule(
        REDUCED_MOTION,
        "[data-slot='dialog-content'][data-starting-style]",
        "[data-slot='dialog-content'][data-ending-style]",
      ).body,
    ).toContain('transform: none')
    expect(findRule(REDUCED_MOTION, "[data-slot='drawer-content']").body).toContain(
      'transition: opacity 200ms var(--ease-out)',
    )
    expect(
      findRule(
        REDUCED_MOTION,
        "[data-slot='drawer-content'][data-starting-style]",
        "[data-slot='drawer-content'][data-ending-style]",
      ).body,
    ).toContain('transform: none')
    expect(findRule(REDUCED_MOTION, '.toast-pill').body).toContain('transition: opacity 400ms ease')
    expect(
      findRule(REDUCED_MOTION, '.toast-pill[data-starting-style]', '.toast-pill[data-ending-style]')
        .body,
    ).toContain('transform: none')
  })

  it('exits every surface on opacity only with the faster exit duration', () => {
    const backdropExit = findRule(
      REDUCED_MOTION,
      "[data-slot='dialog-backdrop'][data-ending-style]",
      "[data-slot='drawer-backdrop'][data-ending-style]",
    )
    expect(backdropExit.body).toContain('transition: opacity 150ms var(--ease-out)')
    expect(backdropExit.body).not.toContain('transform')
    expect(findRule(REDUCED_MOTION, "[data-slot='dialog-content'][data-ending-style]").body).toBe(
      'transition: opacity 150ms var(--ease-out);',
    )
    expect(findRule(REDUCED_MOTION, "[data-slot='drawer-content'][data-ending-style]").body).toBe(
      'transition: opacity 150ms var(--ease-out);',
    )
  })
})

describe('@ui-sdk/core presence contract', () => {
  it('still emits the style attributes and swipe variables base.css targets', () => {
    expect(PRESENCE_SOURCE).toContain('"data-starting-style"')
    expect(PRESENCE_SOURCE).toContain('"data-ending-style"')
    expect(TOAST_API_SOURCE).toContain('"data-swiping"')
    expect(TOAST_API_SOURCE).toContain('"--toast-swipe-x"')
    expect(TOAST_API_SOURCE).toContain('"--toast-swipe-y"')
  })
})
