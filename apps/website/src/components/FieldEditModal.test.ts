// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import FieldEditModal from './FieldEditModal.vue'

function createAnimationStub() {
  return {
    cancel() {},
    pause() {},
    commitStyles() {},
    currentTime: 0,
    startTime: 0,
    onfinish: null,
  }
}

if (!('getAnimations' in Element.prototype)) {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
}

if (!('animate' in Element.prototype)) {
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value: () => createAnimationStub(),
  })
}

Element.prototype.scrollIntoView = () => {}
Element.prototype.checkVisibility = () => true

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

window.ResizeObserver = ResizeObserverStub

const testingStyles = document.createElement('style')
testingStyles.setAttribute('data-ui-sdk-testing', '')
testingStyles.textContent = '[popover][data-open]{display:block!important}'
document.head.append(testingStyles)

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        device: { saving: 'Saving…' },
        modal: { cancel: 'Cancel', confirm: 'Confirm' },
        validation: {
          nameTooLong: 'Names can be at most {max} characters.',
          nameSingleLine: 'Names cannot contain line breaks or other special characters.',
          descriptionTooLong: 'Descriptions can be at most {max} characters.',
          required: 'Please fill in this field.',
        },
      },
    },
  })
}

type ModalProps = {
  modelValue: string
  title: string
  kind: 'name' | 'description'
  required?: boolean
  multiline?: boolean
  placeholder?: string
  loading?: boolean
  error?: string
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountModal(props: ModalProps) {
  const saves: string[] = []
  const cancels: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(FieldEditModal, {
        ...props,
        onSave: (value: string) => saves.push(value),
        onCancel: () => cancels.push(1),
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { saves, cancels }
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

function textInput(): HTMLInputElement {
  const input = dialogContent().querySelector<HTMLInputElement>('input[type="text"]')
  if (!input) throw new Error('text input is missing')
  return input
}

function pressEnter(target: HTMLElement, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  return event
}

describe('FieldEditModal', () => {
  it('hints the done key and turns off text aids on the single-line input', async () => {
    mountModal({ modelValue: 'Living room', title: 'Edit name', kind: 'name' })
    await flush()

    const input = textInput()
    expect(input.getAttribute('inputmode')).toBe('text')
    expect(input.getAttribute('enterkeyhint')).toBe('done')
    expect(input.getAttribute('autocapitalize')).toBe('off')
    expect(input.getAttribute('autocorrect')).toBe('off')
    expect(input.getAttribute('spellcheck')).toBe('false')

    const counter = dialogContent().querySelector<HTMLParagraphElement>('p')
    expect(counter?.classList.contains('tabular-nums')).toBe(true)
    expect(counter?.textContent?.replace(/\s+/g, '')).toBe('11/16')
  })

  it('does not save when Enter commits an IME candidate', async () => {
    const { saves } = mountModal({ modelValue: '客厅', title: 'Edit name', kind: 'name' })
    await flush()

    const event = pressEnter(textInput(), { isComposing: true })

    expect(saves).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('does not save for the legacy IME Enter key code', async () => {
    const { saves } = mountModal({ modelValue: '客厅', title: 'Edit name', kind: 'name' })
    await flush()

    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    textInput().dispatchEvent(event)

    expect(saves).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('saves the draft on a normal Enter press', async () => {
    const { saves } = mountModal({ modelValue: 'Living room', title: 'Edit name', kind: 'name' })
    await flush()

    const event = pressEnter(textInput())

    expect(saves).toEqual(['Living room'])
    expect(event.defaultPrevented).toBe(true)
  })
})
