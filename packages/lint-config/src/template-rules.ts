import type { Rule } from 'eslint'
import type { AST } from 'vue-eslint-parser'

const INSET =
  /(?:^|[;{,\s])['"]?inset(?:-(?:inline|block)(?:-(?:start|end))?|(?:Inline|Block)(?:Start|End)?)?['"]?\s*:/

const STRINGS = /'([^'\\]*)'|"([^"\\]*)"|`([^`\\$]*)`/g

export type BlocklistEntry = [RegExp, { message: string }]

interface BlockedUtility {
  name: string
  reason: string
}

function normalizeClass(token: string): string {
  let depth = 0
  let variantEnd = -1
  for (let i = 0; i < token.length; i++) {
    const char = token[i]
    if (char === '[') depth++
    else if (char === ']') depth--
    else if (char === ':' && depth === 0) variantEnd = i
  }
  return (variantEnd >= 0 ? token.slice(variantEnd + 1) : token).replace(/^!/, '')
}

function stringsIn(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(STRINGS)) found.push(match[1] ?? match[2] ?? match[3] ?? '')
  return found
}

function blockedIn(value: string, blocklist: readonly BlocklistEntry[]): BlockedUtility[] {
  const found: BlockedUtility[] = []
  for (const token of value.split(/\s+/).filter(Boolean)) {
    const name = normalizeClass(token)
    const hit = blocklist.find(([pattern]) => pattern.test(name))
    if (hit) found.push({ name, reason: hit[1].message })
  }
  return found
}

function expressionText(context: Rule.RuleContext, value: AST.VExpressionContainer): string {
  const expression = value.expression ?? value
  return context.sourceCode.text.slice(expression.range[0], expression.range[1])
}

function attributeName(node: AST.VAttribute | AST.VDirective): string {
  if (!node.directive) return node.key.name
  if (node.key.argument?.type === 'VIdentifier') {
    return `${node.key.name.name}:${node.key.argument.name}`
  }
  return ''
}

interface TemplateVisitor {
  VAttribute: (node: AST.VAttribute | AST.VDirective) => void
}

function templateBodyVisitor(
  context: Rule.RuleContext,
  visitor: TemplateVisitor,
  scriptVisitor: Rule.RuleListener = {},
): Rule.RuleListener {
  const services = context.sourceCode.parserServices
  return services.defineTemplateBodyVisitor
    ? services.defineTemplateBodyVisitor(visitor, scriptVisitor)
    : scriptVisitor
}

const STYLE_BLOCK = /<style\b([^>]*)>([\s\S]*?)<\/style>/g
const SCOPED_ATTRIBUTE = /(?:^|\s)scoped(?:\s|$)/
const SLOT_SELECTOR = /\[data-slot\b/g
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g

export const CSS_LAYER_PATTERNS: [RegExp, 'cssLayer' | 'layeredSdkCss'][] = [
  [/(?:@layer\b|@import\b[^;]*\blayer\s*\()/g, 'cssLayer'],
  [/@ui-sdk\/core\/(?:layer|web)\.css/g, 'layeredSdkCss'],
]

export function blankCssComments(css: string): string {
  return css.replace(CSS_COMMENT, (comment) => ' '.repeat(comment.length))
}

export type UnsupportedMotionMessageId =
  | 'startingStyle'
  | 'propertyRule'
  | 'discreteTransition'
  | 'timeline'
  | 'linearEasing'
  | 'transitionAll'
  | 'transformProperty'

export const UNSUPPORTED_MOTION_PATTERNS: [RegExp, UnsupportedMotionMessageId][] = [
  [/@starting-style\b/g, 'startingStyle'],
  [/@property\b/g, 'propertyRule'],
  [/\btransition-behavior\b(?:\s*:\s*allow-discrete)?|\ballow-discrete\b/g, 'discreteTransition'],
  [
    /(?:animation-timeline|animation-composition|animation-range(?:-start|-end)?|scroll-timeline|view-timeline|timeline-scope|view-transition-[a-z-]+)\b|@view-transition\b/g,
    'timeline',
  ],
  [/(?<![\w-])linear\s*\(/g, 'linearEasing'],
  [/(?:^|[;{])\s*(transition(?:-property)?\s*:[^;{}]*?(?<![\w-])all\b)/gi, 'transitionAll'],
  [
    /(?:^|[;{])\s*((?:scale|rotate)\s*:|translate\s*:(?!\s*none\s*(?:!\s*important\s*)?(?:\s*[;}]|$)))/gi,
    'transformProperty',
  ],
]

const noTemplateInset: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow inline inset in template styles.' },
    schema: [],
    messages: {
      runtimeInset:
        'Chrome below 87 drops an inline `inset`, and no build step rewrites inline styles. Write `top`, `right`, `bottom`, and `left` instead.',
    },
  },
  create(context) {
    return templateBodyVisitor(context, {
      VAttribute(node) {
        const name = attributeName(node)
        const value = node.value
        if (!value) return
        let text = ''
        if (name === 'style' && value.type === 'VLiteral') text = value.value
        if (name === 'bind:style' && value.type === 'VExpressionContainer') {
          text = expressionText(context, value)
        }
        if (text && INSET.test(text)) context.report({ loc: node.loc, messageId: 'runtimeInset' })
      },
    })
  },
}

export function createDynamicBlockedUtilityRule(
  blocklist: readonly BlocklistEntry[],
): Rule.RuleModule {
  return {
    meta: {
      type: 'problem',
      docs: { description: 'Disallow blocked UnoCSS utilities in bound class attributes.' },
      schema: [],
      messages: { inBlocklist: '"{{name}}" is in blocklist: {{reason}}' },
    },
    create(context) {
      return templateBodyVisitor(context, {
        VAttribute(node) {
          if (attributeName(node) !== 'bind:class') return
          const value = node.value
          if (!value || value.type !== 'VExpressionContainer') return
          for (const text of stringsIn(expressionText(context, value))) {
            for (const { name, reason } of blockedIn(text, blocklist)) {
              context.report({ loc: node.loc, messageId: 'inBlocklist', data: { name, reason } })
            }
          }
        },
      })
    },
  }
}

const noScopedSlotSelector: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow data-slot selectors in scoped style blocks.' },
    schema: [],
    messages: {
      scopedSlot:
        "A scoped `[data-slot]` selector needs the SDK-rendered element to carry this component's scope id, and the legacy bundle does not forward it to SDK roots. Put the rule in `src/styles/base.css`.",
    },
  },
  create(context) {
    const source = context.sourceCode
    return {
      Program() {
        for (const block of source.text.matchAll(STYLE_BLOCK)) {
          const [, attributes = '', body = ''] = block
          if (!SCOPED_ATTRIBUTE.test(attributes)) continue
          const bodyStart = (block.index ?? 0) + block[0].indexOf('>') + 1
          for (const match of blankCssComments(body).matchAll(SLOT_SELECTOR)) {
            const loc = source.getLocFromIndex(bodyStart + match.index)
            context.report({ loc: { start: loc, end: loc }, messageId: 'scopedSlot' })
          }
        }
      },
    }
  },
}

const noCssLayer: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow CSS layers and layered SDK stylesheets in style blocks.' },
    schema: [],
    messages: {
      cssLayer:
        'Chrome below 99 drops every rule inside an `@layer` block. Write the rules unlayered.',
      layeredSdkCss:
        '`@ui-sdk/core/layer.css` and `web.css` ship layered rules with `:has`, `oklch`, and `light-dark` that Chrome 70 drops. Write the needed rules unlayered.',
    },
  },
  create(context) {
    const source = context.sourceCode
    return {
      Program() {
        for (const block of source.text.matchAll(STYLE_BLOCK)) {
          const bodyStart = (block.index ?? 0) + block[0].indexOf('>') + 1
          const body = blankCssComments(block[2] ?? '')
          const report = (messageId: string, match: RegExpExecArray) => {
            const loc = source.getLocFromIndex(bodyStart + match.index)
            context.report({ loc: { start: loc, end: loc }, messageId })
          }
          for (const [pattern, messageId] of CSS_LAYER_PATTERNS) {
            for (const match of body.matchAll(pattern)) report(messageId, match)
          }
        }
      },
    }
  },
}

function hasStartingVariant(token: string): boolean {
  let depth = 0
  let start = 0
  for (let i = 0; i < token.length; i++) {
    const char = token[i]
    if (char === '[') depth++
    else if (char === ']') depth--
    else if (char === ':' && depth === 0) {
      if (token.slice(start, i) === 'starting') return true
      start = i + 1
    }
  }
  return false
}

const noUnsupportedMotion: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow motion CSS and utilities that Chrome 70 cannot run.' },
    schema: [],
    messages: {
      startingStyle:
        '`@starting-style` and the `starting:` variant need Chrome 117, and Chrome 70 ignores them. Toggle a data attribute with a transition instead.',
      propertyRule:
        '`@property` needs Chrome 85, and Chrome 70 drops the rule. Declare plain custom properties in `src/styles/base.css`.',
      discreteTransition:
        '`transition-behavior: allow-discrete` needs Chrome 117, and Chrome 70 ignores it. Toggle the element state with a transition instead.',
      timeline:
        'Animation timelines, composition, ranges, scroll/view timelines, view transitions and timeline-scope need Chrome 112-115+, and Chrome 70 ignores them. Use WAAPI `element.animate()` or a CSS transition instead.',
      linearEasing:
        'CSS `linear()` easing needs Chrome 113, and Chrome 70 drops the whole timing function. Use `cubic-bezier()` or the `--ease-*` tokens.',
      transitionAll:
        '`transition: all` animates every changing property. List the properties (transform, opacity, color) or use `press`, `press-tint`, `transition-transform`, or `transition-colors`.',
      transformProperty:
        'Independent `translate`, `scale`, and `rotate` need Chrome 104, and Chrome 70 ignores them. Use `transform`; `translate: none` is the only allowed reset.',
    },
  },
  create(context) {
    const source = context.sourceCode
    return templateBodyVisitor(
      context,
      {
        VAttribute(node) {
          const name = attributeName(node)
          const value = node.value
          if (!value) return
          const strings: string[] = []
          if (name === 'class' && value.type === 'VLiteral') strings.push(value.value)
          if (name === 'bind:class' && value.type === 'VExpressionContainer') {
            strings.push(...stringsIn(expressionText(context, value)))
          }
          for (const text of strings) {
            for (const token of text.split(/\s+/).filter(Boolean)) {
              if (hasStartingVariant(token)) {
                context.report({ loc: node.loc, messageId: 'startingStyle' })
              }
            }
          }
          const inlineStyles: string[] = []
          if (name === 'style' && value.type === 'VLiteral') inlineStyles.push(value.value)
          if (name === 'bind:style' && value.type === 'VExpressionContainer') {
            const text = expressionText(context, value)
            inlineStyles.push(text, ...stringsIn(text))
          }
          for (const inlineStyle of inlineStyles) {
            for (const [pattern, messageId] of UNSUPPORTED_MOTION_PATTERNS) {
              if (inlineStyle.match(pattern) !== null) {
                context.report({ loc: node.loc, messageId })
              }
            }
          }
        },
      },
      {
        Program() {
          for (const block of source.text.matchAll(STYLE_BLOCK)) {
            const bodyStart = (block.index ?? 0) + block[0].indexOf('>') + 1
            const body = blankCssComments(block[2] ?? '')
            for (const [pattern, messageId] of UNSUPPORTED_MOTION_PATTERNS) {
              for (const match of body.matchAll(pattern)) {
                const loc = source.getLocFromIndex(bodyStart + match.index)
                context.report({ loc: { start: loc, end: loc }, messageId })
              }
            }
          }
        },
      },
    )
  },
}

const HTML_COMMENT = /<!--[\s\S]*?-->/g
const STYLE_BODY = /<style\b[^>]*>([\s\S]*?)<\/style>/g

const noMarkupComments: Rule.RuleModule = {
  meta: {
    type: 'problem',
    fixable: 'code',
    docs: { description: 'Disallow HTML and CSS comments in Vue single-file components.' },
    schema: [],
    messages: {
      comment: 'Comments are not allowed. Put the fact in a name, a type, a test, or a lint rule.',
    },
  },
  create(context) {
    const source = context.sourceCode
    return {
      Program() {
        const report = (start: number, end: number) => {
          context.report({
            loc: { start: source.getLocFromIndex(start), end: source.getLocFromIndex(end) },
            messageId: 'comment',
            fix: (fixer) => fixer.removeRange([start, end]),
          })
        }
        for (const match of source.text.matchAll(HTML_COMMENT)) {
          report(match.index, match.index + match[0].length)
        }
        for (const block of source.text.matchAll(STYLE_BODY)) {
          const bodyStart = (block.index ?? 0) + block[0].indexOf('>') + 1
          for (const comment of (block[1] ?? '').matchAll(CSS_COMMENT)) {
            report(bodyStart + comment.index, bodyStart + comment.index + comment[0].length)
          }
        }
      },
    }
  },
}

export const templateRules = {
  meta: { name: 'vois-template' },
  rules: {
    'no-markup-comments': noMarkupComments,
    'no-template-inset': noTemplateInset,
    'no-scoped-slot-selector': noScopedSlotSelector,
    'no-css-layer': noCssLayer,
    'no-unsupported-motion': noUnsupportedMotion,
  },
}
