// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import BaseDrawer from './BaseDrawer.vue'

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountDrawer(label = 'Coordinates') {
  const host = document.createElement('div')
  document.body.append(host)
  const closes: number[] = []
  const app = createApp({
    render: () =>
      h(BaseDrawer, { label, onClose: () => closes.push(1) }, { default: () => h('p', 'Content') }),
  })
  app.use(
    createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { modal: { close: 'Close' } } },
    }),
  )
  app.mount(host)
  active = { app, host }
  return { closes }
}

function drawerEl(): HTMLElement {
  const drawer = document.querySelector<HTMLElement>('[role="region"]')
  if (!drawer) throw new Error('drawer is missing')
  return drawer
}

function grabber(): HTMLButtonElement {
  const button = drawerEl().querySelector<HTMLButtonElement>('button[aria-label="Close"]')
  if (!button) throw new Error('grabber is missing')
  return button
}

describe('BaseDrawer', () => {
  it('names the sheet and renders its content', async () => {
    mountDrawer()
    await flush()

    expect(drawerEl().getAttribute('aria-label')).toBe('Coordinates')
    expect(drawerEl().textContent).toContain('Content')
  })

  it('closes from a tap on the grabber', async () => {
    const { closes } = mountDrawer()
    await flush()

    grabber().click()

    expect(closes).toHaveLength(1)
  })

  it('dismisses on a long drag and snaps back on a short one', async () => {
    const { closes } = mountDrawer()
    await flush()
    const button = grabber()
    const down = (y: number) =>
      button.dispatchEvent(new MouseEvent('pointerdown', { clientY: y, bubbles: true }))
    const move = (y: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientY: y }))
    const up = () => window.dispatchEvent(new MouseEvent('pointerup'))

    down(100)
    move(140)
    await flush()
    expect(drawerEl().style.transform).toBe('translateY(40px)')

    up()
    await flush()
    expect(drawerEl().style.transform).toBe('')
    expect(closes).toHaveLength(0)
    // The click that follows the gesture must not close it as well.
    button.click()
    expect(closes).toHaveLength(0)

    down(100)
    button.click()
    expect(closes).toHaveLength(1)

    down(100)
    move(220)
    up()
    expect(closes).toHaveLength(2)
  })
})
