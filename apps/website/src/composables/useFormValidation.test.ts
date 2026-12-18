import { describe, expect, it } from 'vite-plus/test'
import { nonEmpty, object, pipe, string } from 'valibot'
import { useFormValidation } from './useFormValidation'

const schema = object({ name: pipe(string(), nonEmpty('required')) })

describe('useFormValidation submitError', () => {
  it('is cleared by validate() on both the success and failure paths', async () => {
    const form = useFormValidation(schema, { name: '' })
    form.submitError.value = 'server rejected'
    await form.validate()
    expect(form.submitError.value).toBe('')

    form.data.value.name = 'filled'
    expect(await form.validate()).toBe(true)
    expect(form.submitError.value).toBe('')
  })

  it('is cleared by resetErrors() together with the field errors', async () => {
    const form = useFormValidation(schema, { name: '' })
    await form.validate()
    form.submitError.value = 'server rejected'
    expect(form.errors.value).not.toEqual({})

    form.resetErrors()
    expect(form.errors.value).toEqual({})
    expect(form.submitError.value).toBe('')
  })

  it('is untouched by validateField()', async () => {
    const form = useFormValidation(schema, { name: '' })
    form.submitError.value = 'server rejected'

    await form.validateField('name')
    expect(form.submitError.value).toBe('server rejected')
  })

  it('accepts a value set from outside the composable', () => {
    const form = useFormValidation(schema, { name: '' })

    form.submitError.value = 'device quota reached'
    expect(form.submitError.value).toBe('device quota reached')
  })
})
