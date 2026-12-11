import { number, object, optional, safeParse } from 'valibot'
import { shallowRef, type ShallowRef } from 'vue'
import { useRouter, type HistoryState } from 'vue-router'

export interface H5NavigationContext {
  accountId?: number
}

export const H5_CONTEXT_STATE_KEY = 'h5Context'

const contextSchema = object({ accountId: optional(number()) })

const stateSchema = object({ [H5_CONTEXT_STATE_KEY]: optional(contextSchema) })

type HistoryStateValue = HistoryState[string]

export function readH5Context(state: HistoryStateValue): H5NavigationContext {
  const parsed = safeParse(stateSchema, state)
  return parsed.success ? { ...parsed.output[H5_CONTEXT_STATE_KEY] } : {}
}

export interface H5ContextState {
  state: HistoryState
}

export interface H5NavigationContextHandle {
  context: ShallowRef<H5NavigationContext>
  withContext: (patch?: Partial<H5NavigationContext>) => H5ContextState
}

const CONTEXT_KEYS = ['accountId'] as const

export function mergeH5Context(
  current: H5NavigationContext,
  patch?: Partial<H5NavigationContext>,
): H5ContextState {
  const merged = { ...current, ...patch }
  if (patch) {
    for (const key of CONTEXT_KEYS) {
      if (key in patch && patch[key] === undefined) delete merged[key]
    }
  }
  return { state: { [H5_CONTEXT_STATE_KEY]: merged } }
}

function currentEntryContext(): H5NavigationContext {
  return readH5Context(window.history.state)
}

let currentContext: ShallowRef<H5NavigationContext> | undefined
let subscribed = false

export function useNavigationContext(): H5NavigationContextHandle {
  const router = useRouter()
  const context = (currentContext ??= shallowRef(currentEntryContext()))

  if (!subscribed) {
    subscribed = true
    router.afterEach((_to, _from, failure) => {
      if (failure) return
      context.value = currentEntryContext()
    })
  }

  return { context, withContext: (patch) => mergeH5Context(currentEntryContext(), patch) }
}
