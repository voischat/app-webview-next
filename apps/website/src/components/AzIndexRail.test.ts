// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import AzIndexRail from './AzIndexRail.vue'

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mountRail(options: { available?: ReadonlySet<string> } = {}) {
  const selected: string[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(AzIndexRail, {
        letters: ['A', 'B', 'C'],
        label: 'Index',
        available: options.available,
        onSelect: (letter: string) => selected.push(letter),
      }),
  })
  app.mount(host)
  active = { app, host }
  return { host, selected }
}

function letterButtons(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('nav > button')]
}

describe('AzIndexRail', () => {
  it('times the letter availability fade with the shared easing', () => {
    const { host } = mountRail({ available: new Set(['A', 'B']) })

    const buttons = letterButtons(host)
    expect(buttons).toHaveLength(3)
    for (const button of buttons) {
      expect(button.classList.contains('transition-opacity')).toBe(true)
      expect(button.classList.contains('duration-150')).toBe(true)
      expect(button.classList.contains('ease-[var(--ease-out)]')).toBe(true)
    }
    expect(buttons[2]?.classList.contains('opacity-40')).toBe(true)
    expect(buttons[2]?.getAttribute('aria-disabled')).toBe('true')
  })

  it('selects only available letters on click', () => {
    const { host, selected } = mountRail({ available: new Set(['A']) })

    const buttons = letterButtons(host)
    buttons[1]?.click()
    buttons[0]?.click()

    expect(selected).toEqual(['A'])
  })
})
