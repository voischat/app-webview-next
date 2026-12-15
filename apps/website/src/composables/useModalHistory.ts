import { nullable, number, object, safeParse } from 'valibot'
import { nextTick, onBeforeUnmount, watch } from 'vue'

const MODAL_STATE_KEY = 'vois-modal'

const markerSchema = object({ [MODAL_STATE_KEY]: nullable(number()) })

interface ModalEntry {
  id: number
  close: () => void
}

const openEntries: ModalEntry[] = []

let nextId = 1
let currentMarkerId: number | null = null
let consumeTimer: number | null = null
let reconcileScheduled = false
let listening = false

function readMarkerId(): number | null {
  const parsed = safeParse(markerSchema, window.history.state)
  return parsed.success ? parsed.output[MODAL_STATE_KEY] : null
}

function isLive(id: number): boolean {
  return openEntries.some((entry) => entry.id === id)
}

function pushEntry(id: number): void {
  window.history.pushState({ [MODAL_STATE_KEY]: id }, '')
  currentMarkerId = id
}

function replaceEntry(id: number): void {
  window.history.replaceState({ [MODAL_STATE_KEY]: id }, '')
  currentMarkerId = id
}

function scheduleConsume(): void {
  if (consumeTimer !== null) return
  consumeTimer = window.setTimeout(() => {
    consumeTimer = null
    const markerId = readMarkerId()
    if (openEntries.length > 0 || markerId === null) return
    currentMarkerId = null
    window.history.back()
  }, 0)
}

function cancelConsume(): void {
  if (consumeTimer === null) return
  window.clearTimeout(consumeTimer)
  consumeTimer = null
}

function reconcile(): void {
  const markerId = readMarkerId()
  const top = openEntries[openEntries.length - 1]

  if (top === undefined) {
    if (markerId !== null && !isLive(markerId)) scheduleConsume()
    return
  }
  if (markerId === top.id) {
    currentMarkerId = top.id
    return
  }
  if (markerId !== null && isLive(markerId)) {
    const anchor = openEntries.findIndex((entry) => entry.id === markerId)
    for (let index = anchor + 1; index < openEntries.length; index += 1) {
      pushEntry(openEntries[index].id)
    }
    return
  }
  if (markerId !== null) {
    replaceEntry(top.id)
    return
  }
  pushEntry(top.id)
}

function scheduleReconcile(): void {
  if (reconcileScheduled) return
  reconcileScheduled = true
  void nextTick(() => {
    reconcileScheduled = false
    reconcile()
  })
}

function handlePopState(): void {
  cancelConsume()
  const markerId = readMarkerId()
  const previous = currentMarkerId
  currentMarkerId = markerId
  if (previous === null || previous === markerId) return
  const popped = openEntries.find((entry) => entry.id === previous)
  if (!popped) return
  popped.close()
}

function ensureListener(): void {
  if (listening) return
  listening = true
  window.addEventListener('popstate', handlePopState)
}

function unregister(id: number): void {
  const index = openEntries.findIndex((entry) => entry.id === id)
  if (index === -1) return
  openEntries.splice(index, 1)
  scheduleReconcile()
}

export function useModalHistory(isOpen: () => boolean, close: () => void): void {
  const id = nextId++
  let registered = false

  watch(
    isOpen,
    (open) => {
      if (open && !registered) {
        registered = true
        cancelConsume()
        ensureListener()
        openEntries.push({ id, close })
        scheduleReconcile()
      } else if (!open && registered) {
        registered = false
        unregister(id)
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    if (registered) {
      registered = false
      unregister(id)
    }
  })
}
