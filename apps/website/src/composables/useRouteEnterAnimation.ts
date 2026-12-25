import { nextTick, onUnmounted, shallowRef, watch } from 'vue'

const ROUTE_ENTER_DURATION_MS = 220

export function useRouteEnterAnimation(path: () => string) {
  const routeAnimating = shallowRef(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = true

  function stop(): void {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    routeAnimating.value = false
  }

  watch(path, (current, previous) => {
    if (current === previous) return
    stop()
    void nextTick(() => {
      if (!active) return
      if (timer !== undefined) clearTimeout(timer)
      routeAnimating.value = true
      timer = setTimeout(() => {
        timer = undefined
        routeAnimating.value = false
      }, ROUTE_ENTER_DURATION_MS)
    })
  })

  onUnmounted(() => {
    active = false
    stop()
  })

  return { routeAnimating }
}
