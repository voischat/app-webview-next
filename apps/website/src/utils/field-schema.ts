import { maxLength, nonEmpty, pipe, regex, string, trim } from 'valibot'

export const MAX_NAME_LENGTH = 16
export const MAX_DESCRIPTION_LENGTH = 60

const CONTROL_CHARACTER_FREE = /^[^\p{Cc}]*$/u

export interface FieldMessages {
  required?: string
  tooLong: string
}

export interface NameMessages extends FieldMessages {
  singleLine: string
}

export function nameSchema(messages: NameMessages) {
  const name = pipe(
    string(),
    trim(),
    maxLength(MAX_NAME_LENGTH, messages.tooLong),
    regex(CONTROL_CHARACTER_FREE, messages.singleLine),
  )
  return messages.required ? pipe(name, nonEmpty(messages.required)) : name
}

export function descriptionSchema(messages: FieldMessages) {
  const description = pipe(string(), trim(), maxLength(MAX_DESCRIPTION_LENGTH, messages.tooLong))
  return messages.required ? pipe(description, nonEmpty(messages.required)) : description
}
