import { nullish, number, object, optional, safeParse, string } from 'valibot'
import { useRouter, type HistoryState } from 'vue-router'

import { closePage } from '~/bridge/close-page-bridge'

const entrySchema = object({
  back: nullish(string()),
  position: optional(number()),
})

type HistoryStateValue = HistoryState[string]

export function historyPosition(state: HistoryStateValue): number {
  const parsed = safeParse(entrySchema, state)
  return parsed.success ? (parsed.output.position ?? 0) : 0
}

export function historyDepth(state: HistoryStateValue, sessionStart: number): number {
  const parsed = safeParse(entrySchema, state)
  if (!parsed.success) return 0

  const { back, position } = parsed.output
  if (back == null || position == null) return 0
  return Math.max(0, position - sessionStart)
}

const SESSION_START_KEY = 'page-back-session-start'
const SESSION_URL_KEY = 'page-back-session-url'

let sessionStart = 0

function sessionLocationKey(): string {
  return `${window.location.pathname}${window.location.hash.split('?')[0]}`
}

function storedSessionStart(): number | null {
  const stored = sessionStorage.getItem(SESSION_START_KEY)
  if (stored === null) return null

  const parsed = Number(stored)
  if (!Number.isInteger(parsed)) return null
  const storedUrl = sessionStorage.getItem(SESSION_URL_KEY)
  if (storedUrl !== null && storedUrl !== sessionLocationKey()) return null
  return parsed
}

export function markSessionStart(): void {
  sessionStart = storedSessionStart() ?? historyPosition(window.history.state)
  sessionStorage.setItem(SESSION_START_KEY, String(sessionStart))
  rememberSessionLocation()
}

export function rememberSessionLocation(): void {
  sessionStorage.setItem(SESSION_URL_KEY, sessionLocationKey())
}

export function usePageBack() {
  const router = useRouter()

  function goBack(steps = 1): void {
    const count = Number.isInteger(steps) ? steps : 1
    const depth = historyDepth(window.history.state, sessionStart)
    if (depth === 0) {
      closePage()
      return
    }

    router.go(-Math.min(count, depth))
  }

  return { goBack }
}
