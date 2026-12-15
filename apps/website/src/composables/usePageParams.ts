import { isSupportBridge, type WebviewBridge } from '@vois/webview-bridge'
import {
  boolean,
  number,
  object,
  optional,
  record,
  safeParse,
  string,
  union,
  unknown,
} from 'valibot'
import { computed, effectScope, shallowRef, watch, type ComputedRef, type ShallowRef } from 'vue'
import { useRoute, useRouter, type Router } from 'vue-router'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { nativeLang, nativeTheme } from '~/composables/useNativePreferences'
import { useCredentialSession } from '~/auth'
import { ACCESS_TOKEN_TIMEOUT_MS } from '~/bridge/constants'

export const PAGE_PARAMS_TIMEOUT_MS = ACCESS_TOKEN_TIMEOUT_MS

export interface PageParams {
  [key: string]: string
}

export type PageParamsStatus = 'pending' | 'ready' | 'error'

const BASE_PAGE_PARAM_NAMES = ['theme', 'lang'] as const

const CREDENTIAL_PARAM_NAME = 'access-token'

export type PageParamsErrorReason = 'timeout' | 'invalid' | 'native' | 'unavailable'

export class PageParamsError extends Error {
  readonly reason: PageParamsErrorReason
  readonly nativeCode: number | undefined

  constructor(reason: PageParamsErrorReason, message: string, nativeCode?: number) {
    super(message)
    this.name = 'PageParamsError'
    this.reason = reason
    this.nativeCode = nativeCode
  }
}

const pageParamsSchema = object({
  errcode: number(),
  errmsg: string(),
  data: optional(record(string(), unknown())),
})

const scalarSchema = union([string(), number(), boolean()])

const INVALID_MESSAGE = 'App 返回的页面参数格式不正确。'

export interface PageParamsBridgeSource {
  supported: () => boolean
  whenReady: () => Promise<WebviewBridge | undefined>
}

export async function fetchPageParams(
  source: PageParamsBridgeSource,
  page: string,
  params: readonly string[] = [],
  timeoutMs: number = PAGE_PARAMS_TIMEOUT_MS,
): Promise<PageParams> {
  if (!source.supported()) return {}

  let answer: unknown
  try {
    answer = await withTimeout(askNative(source, page, params), timeoutMs)
  } catch (failure) {
    if (failure instanceof PageParamsError) throw failure
    throw new PageParamsError('invalid', INVALID_MESSAGE)
  }

  if (answer === undefined) throw new PageParamsError('timeout', '获取页面参数超时，请重试。')

  const decoded = safeParse(pageParamsSchema, answer)
  if (!decoded.success) throw new PageParamsError('invalid', INVALID_MESSAGE)
  if (decoded.output.errcode !== 0) {
    throw new PageParamsError('native', 'App 无法提供页面参数，请重试。', decoded.output.errcode)
  }

  const values: PageParams = {}
  for (const [key, value] of Object.entries(decoded.output.data ?? {})) {
    const scalar = safeParse(scalarSchema, value)
    if (scalar.success) values[key] = String(scalar.output)
  }
  return values
}

async function askNative(source: PageParamsBridgeSource, page: string, params: readonly string[]) {
  const bridge = await source.whenReady()
  if (!bridge) throw new PageParamsError('unavailable', '请在 App 中打开本页面。')
  return bridge.request('get-page-params', {
    page,
    params: [...params],
  })
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

interface AttemptOutcome {
  payloadNames: string[]
  values: PageParams
}

interface ExchangeEntry {
  requested: Set<string>
  attempt: { reading: Promise<AttemptOutcome> } | undefined
  settled: AttemptOutcome | undefined
}

export interface PageParamsExchange {
  fetchPageParams(
    page: string,
    names: readonly string[],
    options?: { fresh?: boolean; timeoutMs?: number },
  ): Promise<PageParams>
}

const registrationGrace = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

const MAX_UNION_RETRIES = 2

export function createPageParamsExchange(source: PageParamsBridgeSource): PageParamsExchange {
  const entries = new Map<string, ExchangeEntry>()

  function entryFor(page: string): ExchangeEntry {
    let entry = entries.get(page)
    if (!entry) {
      entry = { requested: new Set(), attempt: undefined, settled: undefined }
      entries.set(page, entry)
    }
    return entry
  }

  function covers(payloadNames: readonly string[], names: readonly string[]): boolean {
    return names.every((name) => payloadNames.includes(name))
  }

  async function readAttempt(
    page: string,
    entry: ExchangeEntry,
    timeoutMs: number,
  ): Promise<AttemptOutcome> {
    const bridge = await source.whenReady()
    if (!bridge) throw new PageParamsError('unavailable', '请在 App 中打开本页面。')
    await registrationGrace()
    const payloadNames = [...entry.requested]
    const values = await fetchPageParams(
      { supported: () => true, whenReady: async () => bridge },
      page,
      payloadNames,
      timeoutMs,
    )
    return { payloadNames, values }
  }

  function startAttempt(entry: ExchangeEntry, page: string, timeoutMs: number) {
    const reading = readAttempt(page, entry, timeoutMs)
      .then((outcome) => {
        if (entry.attempt?.reading === reading) entry.settled = outcome
        return outcome
      })
      .finally(() => {
        if (entry.attempt?.reading === reading) entry.attempt = undefined
      })
    return { reading }
  }

  async function readShared(
    page: string,
    names: readonly string[],
    fresh: boolean,
    timeoutMs: number,
  ): Promise<PageParams> {
    const entry = entryFor(page)
    for (let round = 0; round <= MAX_UNION_RETRIES; round++) {
      if (fresh) {
        entry.requested = new Set()
        entry.attempt = undefined
        entry.settled = undefined
      }
      if (entry.settled && covers(entry.settled.payloadNames, names)) {
        return entry.settled.values
      }
      for (const name of names) entry.requested.add(name)
      entry.attempt ??= startAttempt(entry, page, timeoutMs)
      const { payloadNames, values } = await entry.attempt.reading
      if (covers(payloadNames, names)) return values
    }
    return (await entry.attempt?.reading)?.values ?? {}
  }

  async function fetchPageParamsShared(
    page: string,
    names: readonly string[],
    options?: { fresh?: boolean; timeoutMs?: number },
  ): Promise<PageParams> {
    const timeoutMs = options?.timeoutMs ?? PAGE_PARAMS_TIMEOUT_MS
    const values = await withTimeout(
      readShared(page, names, options?.fresh ?? false, timeoutMs),
      timeoutMs,
    )
    if (values === undefined) throw new PageParamsError('timeout', '获取页面参数超时，请重试。')
    return values
  }

  return { fetchPageParams: fetchPageParamsShared }
}

export interface PageParamsStore {
  params: ShallowRef<PageParams>
  status: ShallowRef<PageParamsStatus>
  error: ShallowRef<PageParamsError | null>
  page: ShallowRef<string | undefined>
  observe(page: string, names?: readonly string[]): void
  reload(): Promise<void>
}

export function createPageParamsStore(
  source: PageParamsBridgeSource,
  coalesced?: PageParamsExchange,
): PageParamsStore {
  const params = shallowRef<PageParams>({})
  const status = shallowRef<PageParamsStatus>('pending')
  const error = shallowRef<PageParamsError | null>(null)

  const observedPage = shallowRef<string | undefined>()
  let requested = new Set<string>()
  let fetchGeneration = 0
  let batched = false
  let inFlight = false
  let rerun = false
  let pendingFreshRead = false
  let idleWaiters: Array<() => void> = []

  function observe(page: string, names: readonly string[] = []): void {
    let changed = false
    if (page !== observedPage.value) {
      retirePendingRead()
      const revisited = observedPage.value !== undefined
      observedPage.value = page
      params.value = {}
      status.value = 'pending'
      error.value = null
      requested = new Set()
      pendingFreshRead = revisited
      changed = true
    }
    for (const name of [...BASE_PAGE_PARAM_NAMES, ...names]) {
      if (requested.has(name)) continue
      requested.add(name)
      changed = true
    }
    if (changed) schedule()
  }

  function retirePendingRead(): void {
    fetchGeneration += 1
    inFlight = false
    rerun = false
  }

  function schedule(): void {
    if (inFlight) {
      rerun = true
      return
    }
    if (batched) return
    batched = true
    queueMicrotask(() => {
      batched = false
      void start()
    })
  }

  async function start(): Promise<void> {
    const page = observedPage.value
    if (page === undefined) return

    const readGeneration = ++fetchGeneration
    const names = [...requested]
    const freshRead = pendingFreshRead
    pendingFreshRead = false
    status.value = 'pending'
    inFlight = true
    try {
      const read = coalesced
        ? coalesced.fetchPageParams(page, names, { fresh: freshRead })
        : fetchPageParams(source, page, names)
      const values = await read
      if (!isCurrent(readGeneration, page)) return
      params.value = hideCredentialParams(values)
      status.value = 'ready'
      error.value = null
      if (values.theme) nativeTheme.value = values.theme
      if (values.lang) nativeLang.value = values.lang
    } catch (failure) {
      if (!isCurrent(readGeneration, page)) return
      error.value =
        failure instanceof PageParamsError
          ? failure
          : new PageParamsError('invalid', INVALID_MESSAGE)
      status.value = 'error'
    } finally {
      if (readGeneration === fetchGeneration) {
        inFlight = false
        if (rerun) {
          rerun = false
          void start()
        } else {
          resolveIdle()
        }
      }
    }
  }

  function isCurrent(readGeneration: number, page: string): boolean {
    return readGeneration === fetchGeneration && page === observedPage.value
  }

  function hideCredentialParams(values: PageParams): PageParams {
    if (!(CREDENTIAL_PARAM_NAME in values)) return values
    const visible: PageParams = {}
    for (const [key, value] of Object.entries(values)) {
      if (key !== CREDENTIAL_PARAM_NAME) visible[key] = value
    }
    return visible
  }

  function whenIdle(): Promise<void> {
    return new Promise((resolve) => {
      idleWaiters.push(resolve)
    })
  }

  function resolveIdle(): void {
    const waiters = idleWaiters
    idleWaiters = []
    for (const resolve of waiters) resolve()
  }

  async function reload(): Promise<void> {
    if (observedPage.value === undefined) return
    retirePendingRead()
    pendingFreshRead = true
    const idle = whenIdle()
    schedule()
    await idle
  }

  return { params, status, error, page: observedPage, observe, reload }
}

export interface PageParamsHandle {
  params: ComputedRef<PageParams>
  status: ShallowRef<PageParamsStatus>
  error: ShallowRef<PageParamsError | null>
  reload: () => Promise<void>
}

const defaultSource: PageParamsBridgeSource = {
  supported: isSupportBridge,
  whenReady: whenWebviewBridge,
}

export const pageParamsExchange = createPageParamsExchange(defaultSource)

const store = createPageParamsStore(defaultSource, pageParamsExchange)

export function usePageParams(names: readonly string[] = []): PageParamsHandle {
  const route = useRoute()
  const { session } = useCredentialSession()

  store.observe(route.path, names)
  startSamePageRefresh(useRouter())

  return {
    params: computed(() => {
      if (!session.value) return store.params.value
      const values = { ...store.params.value }
      delete values['login-id']
      if (session.value.userId !== undefined) values['login-id'] = String(session.value.userId)
      return values
    }),
    status: store.status,
    error: store.error,
    reload: () => store.reload(),
  }
}

let samePageRefreshStarted = false

function startSamePageRefresh(router: Router): void {
  if (samePageRefreshStarted) return
  samePageRefreshStarted = true

  effectScope(true).run(() => {
    watch(
      () => router.currentRoute.value.fullPath,
      () => {
        if (router.currentRoute.value.path === store.page.value) void store.reload()
      },
      { flush: 'pre' },
    )
  })
}
