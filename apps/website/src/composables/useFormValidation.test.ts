// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { nonEmpty, object, pipe, string } from 'valibot'
import { installJsdomStubs } from '~/test/jsdom'
import { useFormValidation } from './useFormValidation'

installJsdomStubs()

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

describe('useFormValidation scroll to first error', () => {
  let scrollSpy: ReturnType<typeof vi.spyOn>
  let mediaSpy: ReturnType<typeof vi.spyOn> | null = null

  afterEach(() => {
    scrollSpy.mockRestore()
    mediaSpy?.mockRestore()
    mediaSpy = null
    document.body.innerHTML = ''
  })

  it('smooth scrolls to the first rendered alert when validation fails', async () => {
    scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView')
    // SAFETY: the component reads only `matches` from the media query list.
    mediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: false,
    } as MediaQueryList)
    const form = useFormValidation(schema, { name: '' })
    const alert = document.createElement('p')
    alert.setAttribute('role', 'alert')
    alert.textContent = '此项不能为空。'
    document.body.append(alert)

    expect(await form.validate()).toBe(false)

    expect(mediaSpy).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
    expect(scrollSpy).toHaveBeenCalledTimes(1)
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
  })

  it('scrolls instantly when reduced motion is requested', async () => {
    scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView')
    // SAFETY: the component reads only `matches` from the media query list.
    mediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
    } as MediaQueryList)
    const form = useFormValidation(schema, { name: '' })
    const alert = document.createElement('p')
    alert.setAttribute('role', 'alert')
    alert.textContent = '此项不能为空。'
    document.body.append(alert)

    expect(await form.validate()).toBe(false)

    expect(scrollSpy).toHaveBeenCalledTimes(1)
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'auto', block: 'center' })
  })

  it('does not scroll on success or on validateField()', async () => {
    scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView')
    const form = useFormValidation(schema, { name: '' })

    form.data.value.name = 'filled'
    expect(await form.validate()).toBe(true)
    await form.validateField('name')
    expect(scrollSpy).not.toHaveBeenCalled()
  })
})
