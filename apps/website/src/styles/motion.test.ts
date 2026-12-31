import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const BASE_CSS = readFileSync(fileURLToPath(new URL('./base.css', import.meta.url)), 'utf8')
const APP_VUE = readFileSync(fileURLToPath(new URL('../App.vue', import.meta.url)), 'utf8')
const SLIDE_VIEW = readFileSync(
  fileURLToPath(new URL('../components/SlideRouterView.vue', import.meta.url)),
  'utf8',
)
const NESTED_SHELLS = [
  '../pages/settings.vue',
  '../pages/settings/friends.vue',
  '../pages/devices/[id].vue',
  '../pages/devices/[id]/groups/[groupId].vue',
].map((file) => ({
  file,
  source: readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'),
}))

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
const LIST_REVEAL_ITEM = ".list-reveal > :not([aria-hidden='true'])"

describe('control state motion', () => {
  it('eases press, disabled and selected state changes on every control', () => {
    const rule = findRule(RULES, 'button', "[role='button']")
    expect(rule.body).toContain(
      'transition: transform 150ms var(--ease-out), background-color 150ms var(--ease-out), color 150ms var(--ease-out), opacity 150ms var(--ease-out)',
    )
  })

  it('keeps state fades and drops the transform under reduced motion', () => {
    const rule = findRule(REDUCED_MOTION, 'button', "[role='button']")
    expect(rule.body).toContain('transition-property: background-color, color, opacity')
    expect(rule.body).not.toContain('transform')
  })
})

describe('page route transition', () => {
  it('slides pages through the shared SlideRouterView', () => {
    expect(APP_VUE).toContain('<SlideRouterView v-else />')
    expect(SLIDE_VIEW).toContain('<div class="route-stage">')
    expect(SLIDE_VIEW).toContain('<RouterView v-if="active" v-slot="{ Component }">')
    expect(SLIDE_VIEW).toContain('const slideName = usePageSlide()')
    expect(SLIDE_VIEW).not.toMatch(/transition:\s*all/)
    expect(SLIDE_VIEW).toMatch(/transform 220ms var\(--ease-out\)/)
  })

  it('slides nested RouterView shells through SlideRouterView with a fallback', () => {
    for (const { file, source } of NESTED_SHELLS) {
      expect(source, file).toContain('<SlideRouterView :active=')
      expect(source, file).toContain('<template #fallback>')
    }
  })

  it('out-ranks page-root utility classes with two-class slide selectors', () => {
    expect(SLIDE_VIEW.match(/^\.page-slide-/m)).toBeNull()
    expect(SLIDE_VIEW).toContain('.route-stage .page-slide-forward-leave-active')
  })

  it('pins the leaving page out of document flow with fixed positioning', () => {
    const rule = findRule(
      cssRules(SLIDE_VIEW),
      '.route-stage .page-slide-forward-leave-active',
      '.route-stage .page-slide-back-leave-active',
    )
    expect(rule.body).toContain('position: fixed')
    expect(rule.body).toContain('top: 0')
    expect(rule.body).toContain('left: 0')
    expect(rule.body).toContain('width: 100%')
    expect(rule.body).not.toContain('position: absolute')
  })

  it('drops the slide transform under reduced motion', () => {
    const reduced = SLIDE_VIEW.slice(SLIDE_VIEW.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reduced).toContain('transform: none')
    expect(reduced).toContain('opacity: 0')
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
