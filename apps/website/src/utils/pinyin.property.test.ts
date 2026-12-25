import fc from 'fast-check'
import { describe, expect, test } from 'vite-plus/test'
import { contactInitial, INITIALS, sortContactsByInitial } from './pinyin'

const name = fc.string({ maxLength: 8 })

describe('contactInitial properties', () => {
  test('is total over the initial rail', () => {
    fc.assert(
      fc.property(name, (value) => {
        expect(INITIALS).toContain(contactInitial(value))
      }),
    )
  })

  test('files names led by an astral symbol under # regardless of what follows', () => {
    fc.assert(
      fc.property(name, (value) => {
        expect(contactInitial(`🦊${value}`)).toBe('#')
      }),
    )
  })
})

describe('sortContactsByInitial properties', () => {
  test('keeps every item and orders by the rail only', () => {
    fc.assert(
      fc.property(fc.array(name, { maxLength: 10 }), (names) => {
        const entries = sortContactsByInitial(names, (value) => value)

        expect(entries.map((entry) => entry.item).sort()).toEqual([...names].sort())
        for (const entry of entries) expect(entry.initial).toBe(contactInitial(entry.item))

        const ranks = entries.map((entry) => INITIALS.indexOf(entry.initial))
        for (let index = 1; index < ranks.length; index++) {
          expect(ranks[index]!).toBeGreaterThanOrEqual(ranks[index - 1]!)
        }
      }),
    )
  })
})
