// @vitest-environment jsdom
import { checkPattern } from '@ui-sdk/core/testing'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, shallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import type { MultiTranslationSkill } from '~/utils/translation-api'
import TranslationEngineSelect from './TranslationEngineSelect.vue'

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
        translation: {
          engine: 'Engine',
          engines: {
            standard: 'Standard',
            contextual: 'Contextual',
          },
        },
      },
    },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountSelect(modelValue: MultiTranslationSkill, disabled = false) {
  const value = shallowRef<MultiTranslationSkill>(modelValue)
  const updates: MultiTranslationSkill[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(TranslationEngineSelect, {
        modelValue: value.value,
        disabled,
        'onUpdate:modelValue': (next: MultiTranslationSkill) => {
          updates.push(next)
          value.value = next
        },
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { value, updates }
}

function trigger(): HTMLButtonElement {
  const element = document.querySelector<HTMLButtonElement>('[role="combobox"]')
  if (!element) throw new Error('engine trigger is missing')
  return element
}

function optionLabeled(label: string): HTMLElement {
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (element) => element.textContent?.includes(label),
  )
  if (!option) throw new Error(`${label} option is missing`)
  return option
}

describe('TranslationEngineSelect', () => {
  it('shows the current engine and names the trigger', async () => {
    mountSelect(4)
    await flush()

    expect(trigger().getAttribute('aria-label')).toBe('Engine')
    expect(trigger().textContent).toContain('Contextual')
  })

  it('emits the contextual engine when chosen', async () => {
    const { updates } = mountSelect(3)
    await flush()

    trigger().click()
    await flush()
    optionLabeled('Contextual').click()
    await flush()

    expect(updates).toContain(4)
    expect(trigger().textContent).toContain('Contextual')
  })

  it('keeps a disabled trigger closed', async () => {
    const { updates } = mountSelect(3, true)
    await flush()

    expect(trigger().disabled).toBe(true)
    trigger().click()
    await flush()

    expect(document.querySelector('[role="listbox"]')).toBeNull()
    expect(updates).toHaveLength(0)
  })

  it('meets the combobox pattern', async () => {
    mountSelect(3)
    await flush()

    await checkPattern(document.body, 'combobox')
  })
})
