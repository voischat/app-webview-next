// @vitest-environment jsdom
import { checkPattern } from '@ui-sdk/core/testing'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, shallowRef, type VNodeChild } from 'vue'
import BaseModal from './BaseModal.vue'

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

type ModalProps = {
  cancelText?: string
  confirmText?: string
  dismissible?: boolean
  footer?: boolean
  title?: string
  tone?: 'primary' | 'danger'
}

type ModalSlots = {
  default: () => VNodeChild
  footer?: () => VNodeChild
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountModal(
  options: { props?: ModalProps; body?: string; footer?: () => VNodeChild } = {},
) {
  const show = shallowRef(true)
  const cancels: number[] = []
  const confirms: number[] = []
  const slots: ModalSlots = {
    default: () => options.body ?? 'This action cannot be undone.',
  }
  if (options.footer) slots.footer = options.footer

  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      show.value
        ? h(
            BaseModal,
            {
              title: 'Delete device',
              ...options.props,
              onCancel: () => {
                cancels.push(1)
                show.value = false
              },
              onConfirm: () => {
                confirms.push(1)
                show.value = false
              },
            },
            slots,
          )
        : null,
  })
  app.mount(host)
  active = { app, host }
  return { show, cancels, confirms }
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

function backdrop(): HTMLElement {
  const layer = document.querySelector<HTMLElement>('[data-slot="dialog-backdrop"]')
  if (!layer) throw new Error('dialog backdrop is missing')
  return layer
}

function footerButtons(): HTMLButtonElement[] {
  return Array.from(dialogContent().querySelectorAll<HTMLButtonElement>('footer button'))
}

function buttonLabeled(label: string): HTMLButtonElement {
  const button = footerButtons().find((element) => element.textContent?.trim() === label)
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

function pressEscape(): void {
  dialogContent().dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
}

function pressOutside(): void {
  document.body.dispatchEvent(
    new PointerEvent('pointerdown', {
      pointerType: 'mouse',
      button: 0,
      clientX: 4,
      clientY: 4,
      bubbles: true,
      cancelable: true,
    }),
  )
  document.body.dispatchEvent(
    new PointerEvent('pointerup', {
      pointerType: 'mouse',
      button: 0,
      clientX: 4,
      clientY: 4,
      bubbles: true,
      cancelable: true,
    }),
  )
}

function touchOutside(): void {
  document.body.dispatchEvent(
    new PointerEvent('pointerdown', {
      pointerType: 'touch',
      clientX: 4,
      clientY: 4,
      bubbles: true,
      cancelable: true,
    }),
  )
  document.body.dispatchEvent(
    new MouseEvent('click', { clientX: 4, clientY: 4, bubbles: true, cancelable: true }),
  )
}

describe('BaseModal', () => {
  it('renders the title and body content', async () => {
    mountModal({ body: 'Nobody will be notified.' })
    await flush()

    expect(dialogContent().querySelector('[data-slot="dialog-title"]')?.textContent).toContain(
      'Delete device',
    )
    expect(dialogContent().textContent).toContain('Nobody will be notified.')
  })

  it('emits confirm from the confirm action', async () => {
    const { cancels, confirms } = mountModal()
    await flush()

    buttonLabeled('Confirm').click()
    await flush()

    expect(confirms).toHaveLength(1)
    expect(cancels).toHaveLength(0)
  })

  it('emits cancel from the cancel action', async () => {
    const { cancels, confirms } = mountModal()
    await flush()

    buttonLabeled('Cancel').click()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(confirms).toHaveLength(0)
  })

  it('keeps the dialog open on Escape while not dismissible', async () => {
    const { cancels } = mountModal({ props: { dismissible: false } })
    await flush()

    pressEscape()
    await flush()

    expect(cancels).toHaveLength(0)
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull()
  })

  it('closes on Escape and emits cancel while dismissible', async () => {
    const { cancels } = mountModal()
    await flush()

    pressEscape()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('replaces the default action row with the footer slot', async () => {
    mountModal({
      footer: () => h('button', { type: 'button', class: 'custom-action' }, 'Acknowledge'),
    })
    await flush()

    expect(buttonLabeled('Acknowledge')).toBeTruthy()
    expect(dialogContent().querySelector('.modal-action')).toBeNull()
  })

  it('renders a content-only modal without a footer when footer is false', async () => {
    mountModal({ props: { footer: false }, body: 'Pick something.' })
    await flush()

    const content = dialogContent()
    expect(content.querySelector('footer')).toBeNull()
    expect(content.querySelectorAll('button')).toHaveLength(0)
    expect(content.textContent).toContain('Pick something.')
  })

  it('closes on an outside pointer press and emits cancel', async () => {
    const { cancels } = mountModal()
    await flush()

    pressOutside()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('closes on a touch tap outside the card and emits cancel', async () => {
    const { cancels } = mountModal()
    await flush()

    touchOutside()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('closes when the backdrop layer itself is clicked, emitting one cancel', async () => {
    const { cancels } = mountModal()
    await flush()

    backdrop().click()
    await flush()

    expect(cancels).toHaveLength(1)
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('ignores a backdrop click while not dismissible', async () => {
    const { cancels } = mountModal({ props: { dismissible: false } })
    await flush()

    backdrop().click()
    await flush()

    expect(cancels).toHaveLength(0)
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull()
  })

  it('contains overscroll and wraps long text in the body', async () => {
    mountModal()
    await flush()

    const content = dialogContent()
    expect(content.classList.contains('max-h-[calc(var(--app-height,100vh)-2rem)]')).toBe(true)
    const body = content.querySelector('.overflow-y-auto')
    expect(body?.classList.contains('overscroll-contain')).toBe(true)
    expect(body?.classList.contains('break-words')).toBe(true)
  })

  it('meets the dialog pattern', async () => {
    const returnFocus = document.createElement('button')
    document.body.append(returnFocus)
    returnFocus.focus()

    mountModal()
    await flush()

    await checkPattern(dialogContent(), 'dialog')
    returnFocus.remove()
  })
})
