import { onUnmounted, shallowRef, watch } from 'vue'

const REVEAL_DURATION_MS = 600
const REVEAL_STAGGER_MS = 24
const MAX_REVEAL_INDEX = 10

export function useListReveal<T>(source: () => readonly T[] | null | undefined) {
  const revealing = shallowRef(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  function stop(): void {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    revealing.value = false
  }

  watch(
    () => source()?.length ?? 0,
    (length, previous) => {
      if (length === 0) {
        stop()
        return
      }
      if ((previous ?? 0) > 0) return
      revealing.value = true
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        revealing.value = false
      }, REVEAL_DURATION_MS)
    },
    { immediate: true },
  )

  onUnmounted(stop)

  function revealStyle(index: number) {
    return { '--reveal-delay': `${Math.min(index, MAX_REVEAL_INDEX) * REVEAL_STAGGER_MS}ms` }
  }

  return { revealing, revealStyle }
}
