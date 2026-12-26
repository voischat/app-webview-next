// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import SearchField from './SearchField.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: { en: { device: { clearSearch: 'Clear search', search: 'Search' } } },
})

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

interface Options {
  clearable?: boolean
  disabled?: boolean
  inputmode?: 'numeric'
  name?: string
}

function mountField(options: Options = {}) {
  const model = shallowRef('')
  const submitted: string[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(SearchField, {
        ...options,
        placeholder: 'Search groups',
        modelValue: model.value,
        'onUpdate:modelValue': (value: string) => {
          model.value = value
        },
        onSubmit: () => submitted.push(model.value),
      }),
  })
  app.use(i18n)
  app.mount(host)
  active = { app, host }
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')
  const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (!input || !submit) throw new Error('search field is missing')
  const clear = () => host.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]')
  return { model, submitted, input, submit, clear }
}

async function type(input: HTMLInputElement, value: string): Promise<void> {
  input.focus()
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

describe('SearchField', () => {
  it('names the field and its action', () => {
    const { input, submit } = mountField({ inputmode: 'numeric', name: 'group' })

    expect(input.placeholder).toBe('Search groups')
    expect(input.getAttribute('aria-label')).toBe('Search groups')
    expect(input.inputMode).toBe('numeric')
    expect(input.name).toBe('group')
    expect(submit.textContent?.trim()).toBe('Search')
  })

  it('submits the typed text and leaves the field', async () => {
    const { model, submitted, input, submit } = mountField()
    await type(input, 'fr')

    submit.click()

    expect(model.value).toBe('fr')
    expect(submitted).toEqual(['fr'])
    expect(document.activeElement).toBe(document.body)
  })

  it('follows the same path when Enter submits the form', async () => {
    const { submitted, input } = mountField()
    await type(input, 'fr')

    input.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

    expect(submitted).toEqual(['fr'])
    expect(document.activeElement).toBe(document.body)
  })

  it('does not submit when Enter only ends IME composition', () => {
    const { submitted, input } = mountField()
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })

    input.dispatchEvent(enter)

    expect(enter.defaultPrevented).toBe(true)
    expect(submitted).toEqual([])
  })

  it('clears from the clear action only when asked to', async () => {
    const plain = mountField()
    await type(plain.input, 'fr')
    expect(plain.clear()).toBeNull()
    expect(plain.input.classList.contains('pr-4')).toBe(true)

    const clearable = mountField({ clearable: true })
    expect(clearable.clear()).toBeNull()
    expect(clearable.input.classList.contains('pr-13')).toBe(true)
    await type(clearable.input, 'fr')
    const clear = clearable.clear()
    if (!clear) throw new Error('clear action is missing')
    expect(clear.classList.contains('h-10')).toBe(true)
    expect(clear.classList.contains('w-10')).toBe(true)

    clear.click()
    await nextTick()

    expect(clearable.model.value).toBe('')
    expect(clearable.clear()).toBeNull()
    expect(clearable.submitted).toEqual([])
  })

  it('disables the field and its action together', () => {
    const { input, submit } = mountField({ disabled: true })

    expect(input.disabled).toBe(true)
    expect(submit.disabled).toBe(true)
  })

  it('hints the search keyboard and turns off text aids', () => {
    const { input } = mountField()

    expect(input.getAttribute('enterkeyhint')).toBe('search')
    expect(input.getAttribute('autocapitalize')).toBe('off')
    expect(input.getAttribute('autocorrect')).toBe('off')
    expect(input.getAttribute('spellcheck')).toBe('false')
  })

  it('gives the submit action press feedback through the shared press shortcut', () => {
    const { submit } = mountField()

    expect(submit.classList.contains('press')).toBe(true)
    expect(submit.classList.contains('disabled:bg-primary-disabled')).toBe(true)
    expect(submit.classList.contains('disabled:text-primary-disabled-text')).toBe(true)
    expect(submit.classList.contains('transition-transform')).toBe(false)
  })

  it('times the focus opacity fade with the shared easing', () => {
    const { input } = mountField()

    expect(input.classList.contains('transition-opacity')).toBe(true)
    expect(input.classList.contains('duration-150')).toBe(true)
    expect(input.classList.contains('ease-[var(--ease-out)]')).toBe(true)
    expect(input.classList.contains('motion-reduce:transition-none')).toBe(true)
  })
})
