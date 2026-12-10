const INSET =
  /(?:^|[;{,\s])['"]?inset(?:-(?:inline|block)(?:-(?:start|end))?|(?:Inline|Block)(?:Start|End)?)?['"]?\s*:/

const STRINGS = /'([^'\\]*)'|"([^"\\]*)"|`([^`\\$]*)`/g

/** Undo wrapper syntax so `md:!grid` is tested as `grid`, the way the engine sees it. */
function normalizeClass(token) {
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

function stringsIn(text) {
  const found = []
  for (const match of text.matchAll(STRINGS)) found.push(match[1] ?? match[2] ?? match[3] ?? '')
  return found
}

function blockedIn(value, blocklist) {
  const found = []
  for (const token of value.split(/\s+/).filter(Boolean)) {
    const name = normalizeClass(token)
    const hit = blocklist.find(([pattern]) => pattern.test(name))
    if (hit) found.push({ name, reason: hit[1] })
  }
  return found
}

function configuredBlocklist(context) {
  return context.settings.vois?.blocklist ?? []
}

function attributeName(node) {
  if (node.key.type === 'VIdentifier') return node.key.name
  if (node.key.type === 'VDirectiveKey' && node.key.argument?.type === 'VIdentifier') {
    return `${node.key.name.name}:${node.key.argument.name}`
  }
  return ''
}

function templateBodyVisitor(context, visitor) {
  const services = context.sourceCode.parserServices
  return services.defineTemplateBodyVisitor ? services.defineTemplateBodyVisitor(visitor) : {}
}

const STYLE_BLOCK = /<style\b([^>]*)>([\s\S]*?)<\/style>/g
const SCOPED_ATTRIBUTE = /(?:^|\s)scoped(?:\s|$)/
const SLOT_SELECTOR = /\[data-slot\b/g
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g

/** Blank CSS comments while keeping every offset, so a mention does not trip the scan. */
function blankComments(css) {
  return css.replace(CSS_COMMENT, (comment) => ' '.repeat(comment.length))
}

export const templateRules = {
  meta: { name: 'vois-template' },
  rules: {
    'no-template-inset': {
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
              text = context.sourceCode.getText(value.expression)
            }
            if (text && INSET.test(text)) context.report({ node, messageId: 'runtimeInset' })
          },
        })
      },
    },
    'no-dynamic-blocked-utility': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow blocked UnoCSS utilities in bound class attributes.' },
        schema: [],
        messages: { inBlocklist: '"{{name}}" is in blocklist: {{reason}}' },
      },
      create(context) {
        const blocklist = configuredBlocklist(context)
        return templateBodyVisitor(context, {
          VAttribute(node) {
            if (attributeName(node) !== 'bind:class') return
            const value = node.value
            if (!value || value.type !== 'VExpressionContainer') return
            for (const text of stringsIn(context.sourceCode.getText(value.expression))) {
              for (const { name, reason } of blockedIn(text, blocklist)) {
                context.report({ node, messageId: 'inBlocklist', data: { name, reason } })
              }
            }
          },
        })
      },
    },
    'no-scoped-slot-selector': {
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
              const bodyStart = block.index + block[0].indexOf('>') + 1
              for (const match of blankComments(body).matchAll(SLOT_SELECTOR)) {
                const loc = source.getLocFromIndex(bodyStart + match.index)
                context.report({ loc: { start: loc, end: loc }, messageId: 'scopedSlot' })
              }
            }
          },
        }
      },
    },
  },
}
