import fc from 'fast-check'
import { safeParse } from 'valibot'
import { describe, expect, test } from 'vite-plus/test'
import {
  descriptionSchema,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  nameSchema,
} from './field-schema'

const CONTROL = /\p{Cc}/u
const nameMessages = { tooLong: 'too long', singleLine: 'single line' }
const requiredNameMessages = { required: 'required', ...nameMessages }
const descriptionMessages = { tooLong: 'too long' }
const requiredDescriptionMessages = { ...descriptionMessages, required: 'required' }

function nameExpected(input: string, required: boolean): boolean {
  const trimmed = input.trim()
  return (
    trimmed.length <= MAX_NAME_LENGTH && !CONTROL.test(trimmed) && (!required || trimmed.length > 0)
  )
}

function descriptionExpected(input: string, required: boolean): boolean {
  const trimmed = input.trim()
  return trimmed.length <= MAX_DESCRIPTION_LENGTH && (!required || trimmed.length > 0)
}

describe('nameSchema properties', () => {
  test('accepts exactly the control-free strings that trim to the limit', () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = safeParse(nameSchema(nameMessages), input)

        expect(result.success).toBe(nameExpected(input, false))
        if (result.success) expect(result.output).toBe(input.trim())
      }),
    )
  })

  test('rejects the empty name only when a required message is given', () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = safeParse(nameSchema(requiredNameMessages), input)

        expect(result.success).toBe(nameExpected(input, true))
        if (result.success) expect(result.output).toBe(input.trim())
      }),
    )
  })
})

describe('descriptionSchema properties', () => {
  test('accepts exactly the strings that trim to the limit and keep their lines', () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = safeParse(descriptionSchema(descriptionMessages), input)

        expect(result.success).toBe(descriptionExpected(input, false))
        if (result.success) expect(result.output).toBe(input.trim())
      }),
    )
  })

  test('rejects the empty description only when a required message is given', () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = safeParse(descriptionSchema(requiredDescriptionMessages), input)

        expect(result.success).toBe(descriptionExpected(input, true))
        if (result.success) expect(result.output).toBe(input.trim())
      }),
    )
  })
})
