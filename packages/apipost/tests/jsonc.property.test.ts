import fc from 'fast-check'
import { describe, expect, test } from 'vite-plus/test'
import { isJsonObject, parseJsonc, sortJson } from '../src/jsonc.ts'
import type { JsonValue } from '../src/types.ts'

/** JSON text has no negative zero: `JSON.stringify(-0)` is `"0"`, so it cannot round-trip. */
const jsonNumber = fc
  .double({ noNaN: true, noDefaultInfinity: true })
  .filter((value) => !Object.is(value, -0))

const jsonValue: fc.Arbitrary<JsonValue> = fc.letrec<{ value: JsonValue }>((tie) => ({
  value: fc.oneof(
    { maxDepth: 3 },
    fc.string(),
    jsonNumber,
    fc.boolean(),
    fc.constant(null),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(fc.string(), tie('value'), { maxKeys: 4 }),
  ),
})).value

/** Serializes a value as JSONC: comments everywhere and a trailing comma per entry. */
function jsoncText(value: JsonValue): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    const items = value.map((item) => `  ${jsoncText(item)}, // item\n`).join('')
    return `[\n${items}]`
  }
  if (isJsonObject(value)) {
    const entries = Object.entries(value)
    if (entries.length === 0) return '{}'
    const lines = entries
      .map(([key, item]) => `  ${JSON.stringify(key)}: ${jsoncText(item)}, /* note */\n`)
      .join('')
    return `{\n${lines}}`
  }
  return JSON.stringify(value)
}

describe('parseJsonc properties', () => {
  test('round-trips any JSON value through plain JSON text', () => {
    fc.assert(
      fc.property(jsonValue, (value) => {
        expect(parseJsonc(JSON.stringify(value))).toEqual(value)
      }),
    )
  })

  test('strips comments and trailing commas around any JSON value', () => {
    fc.assert(
      fc.property(jsonValue, (value) => {
        expect(parseJsonc(jsoncText(value))).toEqual(value)
      }),
    )
  })

  test('keeps comment-like text inside strings intact', () => {
    const tricky = fc.record({
      slashes: fc.constantFrom('//', '/*', '*/', '// }', '/* ]'),
      braces: fc.constantFrom('}', ']', ',}', ',]', '",}"'),
    })
    fc.assert(
      fc.property(tricky, (parts) => {
        const value = { text: `${parts.slashes} ${parts.braces}` }
        expect(parseJsonc(JSON.stringify(value))).toEqual(value)
      }),
    )
  })
})

describe('sortJson properties', () => {
  test('is idempotent and preserves the value', () => {
    fc.assert(
      fc.property(jsonValue, (value) => {
        const once = sortJson(value)
        expect(once).toEqual(value)
        expect(sortJson(once)).toEqual(once)
      }),
    )
  })

  test('serializes equal objects identically regardless of key order', () => {
    // fast-check dictionaries have a null prototype; JSON objects do not.
    const pairs = fc
      .dictionary(fc.string(), fc.integer(), { maxKeys: 5 })
      .map((entries) => ({ ...entries }))
    fc.assert(
      fc.property(pairs, (entries) => {
        const forward = sortJson(entries)
        const reversed = sortJson(Object.fromEntries(Object.entries(entries).reverse()))
        expect(JSON.stringify(forward)).toBe(JSON.stringify(reversed))
      }),
    )
  })
})
