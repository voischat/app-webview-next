// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import { useListReveal } from './useListReveal'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

function mountReveal(initial: number[]) {
  const items = shallowRef(initial)
  let api: ReturnType<typeof useListReveal<number>> | undefined
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      api = useListReveal(() => items.value)
      return () => h('div')
    },
  })
  app.mount(host)
  return { items, api: api!, app }
}

describe('useListReveal', () => {
  it('reveals when a list first fills and stops after the duration', async () => {
    vi.useFakeTimers()
    const { items, api } = mountReveal([])
    expect(api.revealing.value).toBe(false)

    items.value = [1, 2, 3]
    await nextTick()
    expect(api.revealing.value).toBe(true)
    vi.advanceTimersByTime(600)
    expect(api.revealing.value).toBe(false)
  })

  it('does not restart when the list grows while already filled', async () => {
    vi.useFakeTimers()
    const { items, api } = mountReveal([1, 2])
    expect(api.revealing.value).toBe(true)
    vi.advanceTimersByTime(600)
    expect(api.revealing.value).toBe(false)

    items.value = [1, 2, 3, 4]
    await nextTick()
    expect(api.revealing.value).toBe(false)
  })

  it('caps the stagger delay at ten steps', () => {
    const { api } = mountReveal([1])
    expect(api.revealStyle(0)).toEqual({ '--reveal-delay': '0ms' })
    expect(api.revealStyle(10)).toEqual({ '--reveal-delay': '240ms' })
    expect(api.revealStyle(25)).toEqual({ '--reveal-delay': '240ms' })
  })
})
