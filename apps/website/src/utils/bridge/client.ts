import { BridgeProtocolError } from '@vois/webview-bridge'
import { number, object, optional, safeParse, string } from 'valibot'
import { ACCESS_TOKEN_TIMEOUT_MS } from './constants'
import { AppBridgeError } from './errors'
import type { AppBridge, BridgeSource } from './types'

const tokenResponseSchema = object({
  errcode: number(),
  errmsg: string(),
  data: optional(object({ 'access-token': optional(string()) })),
})

/** Explicit sign-in takes priority, including over a native read already in flight. */
export function createAppBridge(
  source: BridgeSource,
  timeoutMs: number = ACCESS_TOKEN_TIMEOUT_MS,
): AppBridge {
  let pending: Promise<string> | undefined

  async function readNativeAccessToken(): Promise<string> {
    if (!source.supported()) {
      // A plain browser has no native side; the page must sign in first.
      throw new AppBridgeError('AUTH_REQUIRED', '请先登录。')
    }

    const page = source.getPage()
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutError = new AppBridgeError('BRIDGE_TIMEOUT', '获取登录信息超时，请重试。')

    try {
      const response = await Promise.race([
        source.whenReady().then((native) => {
          if (!active) throw timeoutError
          if (!native) {
            throw new AppBridgeError('BRIDGE_UNAVAILABLE', '登录信息不可用，请重试。')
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
        throw new AppBridgeError('AUTH_REQUIRED', '登录信息不可用，请重新登录。')
      }
      return data['access-token']
    } catch (error) {
      if (error instanceof BridgeProtocolError) {
        throw new AppBridgeError('BRIDGE_INVALID_RESPONSE', 'App 返回的登录信息格式不正确。')
      }
      throw error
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
