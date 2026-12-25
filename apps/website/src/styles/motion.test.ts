import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const BASE_CSS = readFileSync(fileURLToPath(new URL('./base.css', import.meta.url)), 'utf8')
const APP_VUE = readFileSync(fileURLToPath(new URL('../App.vue', import.meta.url)), 'utf8')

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

function keyframeFrames(name: string): Record<string, string> {
  return Object.fromEntries(
    cssRules(blockAfter(BASE_CSS, `@keyframes ${name}`)).map((rule) => [
      rule.selectors.join(', '),
      rule.body,
    ]),
  )
}

const RULES = cssRules(BASE_CSS)
const REDUCED_MOTION = cssRules(blockAfter(BASE_CSS, '@media (prefers-reduced-motion: reduce)'))
const SHEET_HOST = "[data-slot='dialog-content'].track-calendar-sheet"
const SHEET_HIDDEN = [`${SHEET_HOST}[data-starting-style]`, `${SHEET_HOST}[data-ending-style]`]
const LIST_REVEAL_ITEM = ".list-reveal > :not([aria-hidden='true'])"
const ROUTE_ENTER_PAGE = '.route-enter .app-layout__content > *'

describe('calendar sheet motion', () => {
  it('slides the sheet in from the bottom and back out with the drawer ease', () => {
    const sheet = findRule(RULES, SHEET_HOST)
    expect(sheet.body).toContain(
      'transition: transform 320ms var(--ease-drawer), opacity 200ms var(--ease-out)',
    )
    const hidden = findRule(RULES, ...SHEET_HIDDEN)
    expect(hidden.body).toContain('opacity: 1')
    expect(hidden.body).toContain('transform: translate(-50%, 100%)')
  })

  it('exits faster than it enters with ease-out on both properties', () => {
    const exit = findRule(RULES, `${SHEET_HOST}[data-ending-style]`)
    expect(exit.body).toContain(
      'transition: transform 200ms var(--ease-out), opacity 150ms var(--ease-out)',
    )
  })

  it('places the sheet overrides after the generic dialog rules', () => {
    const dialog = findRule(RULES, "[data-slot='dialog-content']")
    const sheet = findRule(RULES, SHEET_HOST)
    expect(sheet.start).toBeGreaterThan(dialog.start)
  })

  it('keeps the centering transform and fades opacity only under reduced motion', () => {
    expect(findRule(REDUCED_MOTION, SHEET_HOST).body).toContain(
      'transition: opacity 200ms var(--ease-out)',
    )
    const hidden = findRule(REDUCED_MOTION, ...SHEET_HIDDEN)
    expect(hidden.body).toContain('opacity: 0')
    expect(hidden.body).toContain('transform: translateX(-50%)')
    expect(hidden.body).not.toContain('none')
    expect(findRule(REDUCED_MOTION, `${SHEET_HOST}[data-ending-style]`).body).toContain(
      'transition: opacity 150ms var(--ease-out)',
    )
  })
})

describe('page route transition', () => {
  it('fades the page root in with opacity only', () => {
    const frames = keyframeFrames('page-enter')
    expect(frames.from).toContain('opacity: 0')
    expect(frames.to).toContain('opacity: 1')
    expect(`${frames.from} ${frames.to}`).not.toMatch(/transform|filter/)
    expect(findRule(RULES, ROUTE_ENTER_PAGE).body).toContain(
      'animation: page-enter 180ms var(--ease-out)',
    )
  })

  it('binds route-enter on AppLayout from the route path watcher', () => {
    expect(APP_VUE).toContain(`<AppLayout :class="{ 'route-enter': routeAnimating }">`)
    expect(APP_VUE).toContain('useRouteEnterAnimation(() => route.path)')
  })

  it('keeps the opacity fade under reduced motion', () => {
    expect(findRule(REDUCED_MOTION, ROUTE_ENTER_PAGE).body).toContain(
      'animation: page-enter 180ms var(--ease-out)',
    )
  })
})

describe('list reveal', () => {
  it('clears items from blur to sharp top to bottom with a stagger delay', () => {
    const frames = keyframeFrames('list-item-reveal')
    expect(frames.from).toContain('opacity: 0')
    expect(frames.from).toContain('filter: blur(4px)')
    expect(frames.from).toContain('transform: translateY(4px)')
    expect(frames.to).toContain('opacity: 1')
    expect(frames.to).toContain('filter: blur(0)')
    expect(frames.to).toContain('transform: none')
    const rule = findRule(RULES, LIST_REVEAL_ITEM)
    expect(rule.body).toContain('animation: list-item-reveal 280ms var(--ease-out) both')
    expect(rule.body).toContain('animation-delay: var(--reveal-delay, 0ms)')
  })

  it('fades items without blur, movement or stagger under reduced motion', () => {
    const frames = keyframeFrames('list-item-reveal-fade')
    expect(frames.from).toContain('opacity: 0')
    expect(frames.to).toContain('opacity: 1')
    expect(`${frames.from} ${frames.to}`).not.toMatch(/transform|filter/)
    const rule = findRule(REDUCED_MOTION, LIST_REVEAL_ITEM)
    expect(rule.body).toContain('animation: list-item-reveal-fade 180ms var(--ease-out) both')
    expect(rule.body).not.toContain('animation-delay')
    expect(rule.body).not.toContain('blur')
    expect(rule.body).not.toContain('translate')
  })
})
