// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import { useRouteEnterAnimation } from './useRouteEnterAnimation'

interface FakeRoute {
  path: string
  query: string
}

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function flush(): Promise<void> {
  await nextTick()
  await nextTick()
}

function mountRouteAnimation(initial: string) {
  const route = shallowRef<FakeRoute>({ path: initial, query: '' })
  let api: ReturnType<typeof useRouteEnterAnimation> | undefined
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      api = useRouteEnterAnimation(() => route.value.path)
      return () => h('div')
    },
  })
  app.mount(host)
  return { route, api: api!, app }
}

describe('useRouteEnterAnimation', () => {
  it('skips the initial route and animates after a path change', async () => {
    vi.useFakeTimers()
    const { route, api } = mountRouteAnimation('/devices')
    expect(api.routeAnimating.value).toBe(false)
    await flush()
    expect(api.routeAnimating.value).toBe(false)

    route.value = { path: '/devices/441', query: '' }
    await flush()
    expect(api.routeAnimating.value).toBe(true)
    vi.advanceTimersByTime(220)
    expect(api.routeAnimating.value).toBe(false)
  })

  it('does not animate for query-only changes', async () => {
    vi.useFakeTimers()
    const { route, api } = mountRouteAnimation('/chat/session')
    route.value = { path: '/chat/session', query: 'sessionId=1' }
    await flush()
    expect(api.routeAnimating.value).toBe(false)
  })

  it('restarts the timer when the path changes mid-animation', async () => {
    vi.useFakeTimers()
    const { route, api } = mountRouteAnimation('/a')
    route.value = { path: '/b', query: '' }
    await flush()
    expect(api.routeAnimating.value).toBe(true)
    vi.advanceTimersByTime(100)
    route.value = { path: '/c', query: '' }
    await flush()
    expect(api.routeAnimating.value).toBe(true)
    vi.advanceTimersByTime(150)
    expect(api.routeAnimating.value).toBe(true)
    vi.advanceTimersByTime(70)
    expect(api.routeAnimating.value).toBe(false)
  })

  it('clears the animation and pending timer on unmount', async () => {
    vi.useFakeTimers()
    const { route, api, app } = mountRouteAnimation('/a')
    route.value = { path: '/b', query: '' }
    await flush()
    expect(api.routeAnimating.value).toBe(true)
    app.unmount()
    expect(api.routeAnimating.value).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})
