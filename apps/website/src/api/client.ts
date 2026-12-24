import md5 from 'md5'
import { i18n } from '~/i18n'
import { useCredentialSession } from '~/auth'
import { bridge } from '~/bridge'

interface WeilaResponse<T> {
  errcode: number
  errmsg: string
  data: T
}

export interface TimeoutOptions {
  timeoutMs?: number
}

export interface RequestOptions extends TimeoutOptions {
  method?: 'GET' | 'POST'
  body?: Record<string, string | number | boolean | readonly (string | number)[] | undefined>
}

const APP_ID = import.meta.env.VITE_APP_ID
const APP_KEY = import.meta.env.VITE_APP_KEY

const FETCH_TIMEOUT_MS = 15_000
const UPLOAD_TIMEOUT_MS = 30_000

export const AUTH_EXPIRED_ERRCODE = 31

const TIMEOUT_ERRCODE = -1

export class WeilaApiError extends Error {
  readonly errcode: number
  readonly errmsg: string

  constructor(errcode: number, errmsg: string, message: string) {
    super(message)
    this.name = 'WeilaApiError'
    this.errcode = errcode
    this.errmsg = errmsg
  }
}

export function isSessionExpiredError(error: Error | null | undefined): boolean {
  return error instanceof WeilaApiError && error.errcode === AUTH_EXPIRED_ERRCODE
}

function errorMessage(errcode: number, errmsg: string): string {
  if (errcode === AUTH_EXPIRED_ERRCODE) return i18n.global.t('error.authExpired')
  return errmsg || i18n.global.t('error.description')
}

function invalidateRejectedSession(errcode: number, usedToken: string): void {
  if (errcode !== AUTH_EXPIRED_ERRCODE) return
  const { session } = useCredentialSession()
  if (session.value?.token === usedToken) session.value = null
}

function serverFailure(errcode: number, errmsg: string, usedToken: string): WeilaApiError {
  invalidateRejectedSession(errcode, usedToken)
  return new WeilaApiError(errcode, errmsg, errorMessage(errcode, errmsg))
}

function httpFailure(response: Response): WeilaApiError {
  return new WeilaApiError(
    response.status,
    response.statusText,
    i18n.global.t('error.networkError'),
  )
}

async function fetchWithTimeout(
  timeoutMs: number,
  request: (signal: AbortSignal) => Promise<Response>,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await request(controller.signal)
  } catch (error) {
    if (controller.signal.aborted) {
      throw new WeilaApiError(TIMEOUT_ERRCODE, '', i18n.global.t('error.networkTimeout'))
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function weilaFetch<T>(
  url: string,
  options: RequestOptions = {},
): Promise<WeilaResponse<T>> {
  const auth = await buildAuthUrl(url)

  const response = await fetchWithTimeout(options.timeoutMs ?? FETCH_TIMEOUT_MS, (signal) =>
    fetch(auth.url, {
      method: options.method ?? 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal,
    }),
  )

  if (!response.ok) throw httpFailure(response)

  // SAFETY: the server contract guarantees the { errcode, errmsg, data } envelope; data shape is the per-endpoint T
  const data = (await response.json()) as WeilaResponse<T>
  if (data.errcode !== 0) throw serverFailure(data.errcode, data.errmsg, auth.token)

  return data
}

export async function weilaUpload(
  file: Blob,
  fileName: string,
  options: TimeoutOptions = {},
): Promise<string> {
  const formData = new FormData()
  formData.append('file', file, fileName)
  const auth = await buildAuthUrl('/v2/common/upload-file')

  const response = await fetchWithTimeout(options.timeoutMs ?? UPLOAD_TIMEOUT_MS, (signal) =>
    fetch(auth.url, { method: 'POST', body: formData, signal }),
  )
  if (!response.ok) throw httpFailure(response)

  // SAFETY: same envelope contract as weilaFetch
  const data = (await response.json()) as WeilaResponse<{ url: string }>
  if (data.errcode !== 0) throw serverFailure(data.errcode, data.errmsg, auth.token)
  return data.data.url
}

async function buildAuthUrl(url: string): Promise<{ url: URL; token: string }> {
  const token = await bridge.getAccessToken()
  const query = generateV2Query(APP_ID, APP_KEY)
  const urlWithAuth = new URL(url, window.location.origin)
  urlWithAuth.searchParams.set('appid', query.appid)
  urlWithAuth.searchParams.set('et', query.et)
  urlWithAuth.searchParams.set('sign', query.sign)
  urlWithAuth.searchParams.set('token', token)
  return { url: urlWithAuth, token }
}

export function generateV2Query(appid: string, appkey: string) {
  const et = Math.floor(Date.now() / 1000)
  const appSign = md5(`${et}${appkey}`)

  return {
    appid,
    et: String(et),
    sign: appSign.slice(12, 20),
  }
}
