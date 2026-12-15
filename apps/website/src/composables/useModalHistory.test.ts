// @vitest-environment jsdom
import { object, optional, safeParse, string } from 'valibot'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, nextTick, shallowRef, type ShallowRef } from 'vue'
import { useModalHistory } from './useModalHistory'

const probeSchema = object({ probe: optional(string()) })

const macrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

async function settle(): Promise<void> {
  await nextTick()
  await macrotask()
  await macrotask()
}

function currentPageProbe(): string | undefined {
  const parsed = safeParse(probeSchema, window.history.state)
  return parsed.success ? parsed.output.probe : undefined
}

interface MountedDialog {
  open: ShallowRef<boolean>
  closes: number[]
  unmount: () => void
}

function mountDialog(): MountedDialog {
  const open = shallowRef(false)
  const closes: number[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      useModalHistory(
        () => open.value,
        () => {
          closes.push(1)
        },
      )
      return () => null
    },
  })
  app.mount(host)
  return {
    open,
    closes,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

const mounted: MountedDialog[] = []

afterEach(async () => {
  for (;;) {
    const dialog = mounted.pop()
    if (dialog === undefined) break
    dialog.open.value = false
    dialog.unmount()
  }
  await settle()
})

describe('useModalHistory', () => {
  it('pushes exactly one history entry when the dialog opens', async () => {
    window.history.pushState({ probe: 'page' }, '')
    const base = window.history.length
    const dialog = mountDialog()
    mounted.push(dialog)

    dialog.open.value = true
    await settle()

    expect(window.history.length).toBe(base + 1)
    expect(currentPageProbe()).toBeUndefined()
    expect(dialog.closes).toHaveLength(0)
  })

  it('closes the dialog on browser back and lands on the page entry', async () => {
    window.history.pushState({ probe: 'page' }, '')
    const dialog = mountDialog()
    mounted.push(dialog)

    dialog.open.value = true
    await settle()
    window.history.back()
    await settle()

    expect(dialog.closes).toHaveLength(1)
    expect(currentPageProbe()).toBe('page')
  })

  it('consumes the pushed entry when the dialog closes programmatically', async () => {
    window.history.pushState({ probe: 'page' }, '')
    const dialog = mountDialog()
    mounted.push(dialog)

    dialog.open.value = true
    await settle()
    expect(currentPageProbe()).toBeUndefined()

    dialog.open.value = false
    await settle()

    expect(dialog.closes).toHaveLength(0)
    expect(currentPageProbe()).toBe('page')
  })

  it('does not double-navigate when the page goes back right after closing', async () => {
    window.history.pushState({ probe: 'detail' }, '')
    const dialog = mountDialog()
    mounted.push(dialog)

    dialog.open.value = true
    await settle()
    expect(currentPageProbe()).toBeUndefined()

    dialog.open.value = false
    window.history.back()
    await settle()

    expect(dialog.closes).toHaveLength(0)
    expect(currentPageProbe()).toBe('detail')
  })

  it('swaps one entry when one dialog closes and another opens in the same tick', async () => {
    window.history.pushState({ probe: 'page' }, '')
    const first = mountDialog()
    const second = mountDialog()
    mounted.push(first, second)

    first.open.value = true
    await settle()
    expect(currentPageProbe()).toBeUndefined()

    first.open.value = false
    second.open.value = true
    await settle()

    expect(first.closes).toHaveLength(0)
    expect(second.closes).toHaveLength(0)
    expect(currentPageProbe()).toBeUndefined()

    window.history.back()
    await settle()

    expect(second.closes).toHaveLength(1)
    expect(first.closes).toHaveLength(0)
    expect(currentPageProbe()).toBe('page')
  })

  it('closes stacked dialogs one back press at a time', async () => {
    window.history.pushState({ probe: 'page' }, '')
    const bottom = mountDialog()
    const top = mountDialog()
    mounted.push(bottom, top)

    bottom.open.value = true
    await settle()
    top.open.value = true
    await settle()

    window.history.back()
    await settle()
    expect(top.closes).toHaveLength(1)
    expect(bottom.closes).toHaveLength(0)
    expect(currentPageProbe()).toBeUndefined()

    window.history.back()
    await settle()
    expect(bottom.closes).toHaveLength(1)
    expect(top.closes).toHaveLength(1)
    expect(currentPageProbe()).toBe('page')
  })
})
