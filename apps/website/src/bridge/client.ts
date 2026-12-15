import { BridgeProtocolError } from '@vois/webview-bridge'
import { number, object, optional, safeParse, string } from 'valibot'
import { ACCESS_TOKEN_TIMEOUT_MS } from './constants'
import { AppBridgeError } from './errors'
import type { AppBridge, BridgeSource } from './types'
import { PageParamsError, type PageParamsExchange } from '~/composables/usePageParams'

const tokenResponseSchema = object({
  errcode: number(),
  errmsg: string(),
  data: optional(object({ 'access-token': optional(string()) })),
})

export interface AppBridgeDeps {
  pageParams?: PageParamsExchange
}

function bridgeErrorFromPageParams(error: PageParamsError): AppBridgeError {
  switch (error.reason) {
    case 'native':
      return new AppBridgeError('NATIVE_ERROR', 'App 无法提供登录信息，请重试。', error.nativeCode)
    case 'timeout':
      return new AppBridgeError('BRIDGE_TIMEOUT', '获取登录信息超时，请重试。')
    case 'unavailable':
      return new AppBridgeError('BRIDGE_UNAVAILABLE', '请在 App 中打开本页面。')
    default:
      return new AppBridgeError('BRIDGE_INVALID_RESPONSE', 'App 返回的登录信息格式不正确。')
  }
}

export function createAppBridge(
  source: BridgeSource,
  timeoutMs: number = ACCESS_TOKEN_TIMEOUT_MS,
  deps: AppBridgeDeps = {},
): AppBridge {
  let pending: Promise<string> | undefined

  async function readNativeAccessToken(): Promise<string> {
    if (!source.supported()) {
      throw new AppBridgeError('BRIDGE_UNAVAILABLE', '请在 App 中打开本页面。')
    }

    const page = source.getPage()

    try {
      if (deps.pageParams) {
        const values = await deps.pageParams.fetchPageParams(page, ['access-token'], { timeoutMs })
        if (!values['access-token']?.trim()) {
          throw new AppBridgeError('AUTH_REQUIRED', '登录信息不可用，请在 App 中登录后重试。')
        }
        return values['access-token']
      }
      return await readTokenDirectly(page, timeoutMs)
    } catch (error) {
      if (error instanceof PageParamsError) throw bridgeErrorFromPageParams(error)
      if (error instanceof BridgeProtocolError) {
        throw new AppBridgeError('BRIDGE_INVALID_RESPONSE', 'App 返回的登录信息格式不正确。')
      }
      throw error
    }
  }

  async function readTokenDirectly(page: string, timeoutMs: number): Promise<string> {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutError = new AppBridgeError('BRIDGE_TIMEOUT', '获取登录信息超时，请重试。')

    try {
      const response = await Promise.race([
        source.whenReady().then((native) => {
          if (!active) throw timeoutError
          if (!native) {
            throw new AppBridgeError('BRIDGE_UNAVAILABLE', '请在 App 中打开本页面。')
          }
          return native.request('get-page-params', { page, params: ['access-token'] })
        }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(timeoutError), timeoutMs)
        }),
      ])
      const decoded = safeParse(tokenResponseSchema, response)
      if (!decoded.success) {
        throw new AppBridgeError('BRIDGE_INVALID_RESPONSE', 'App 返回的登录信息格式不正确。')
      }
      const { errcode, data } = decoded.output
      if (errcode !== 0) {
        throw new AppBridgeError('NATIVE_ERROR', 'App 无法提供登录信息，请重试。', errcode)
      }
      if (!data?.['access-token']?.trim()) {
        throw new AppBridgeError('AUTH_REQUIRED', '登录信息不可用，请在 App 中登录后重试。')
      }
      return data['access-token']
    } finally {
      active = false
      clearTimeout(timer)
    }
  }

  async function readAccessToken(): Promise<string> {
    try {
      const token = await readNativeAccessToken()
      return readCredentialToken() ?? token
    } catch (error) {
      const credentialToken = readCredentialToken()
      if (credentialToken !== undefined) return credentialToken
      if (!source.login) throw error
      const token = await source.login()
      const selectedToken = readCredentialToken()
      if (selectedToken !== undefined) return selectedToken
      if (!token.trim()) {
        throw new AppBridgeError('AUTH_REQUIRED', '登录信息不可用，请重试。')
      }
      return token
    }
  }

  function readCredentialToken(): string | undefined {
    const token = source.credentialToken?.()
    if (token !== undefined && !token.trim()) {
      throw new AppBridgeError('AUTH_REQUIRED', '登录信息不可用，请重新登录。')
    }
    return token
  }

  function getAccessToken(): Promise<string> {
    try {
      const token = readCredentialToken()
      if (token !== undefined) return Promise.resolve(token)
    } catch (error) {
      return Promise.reject(error)
    }
    pending ??= readAccessToken().finally(() => {
      pending = undefined
    })
    return pending
  }

  return { getAccessToken }
}
