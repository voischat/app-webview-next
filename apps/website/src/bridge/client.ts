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

export function createAppBridge(
  source: BridgeSource,
  timeoutMs: number = ACCESS_TOKEN_TIMEOUT_MS,
): AppBridge {
  let pending: Promise<string> | undefined

  async function readNativeAccessToken(): Promise<string> {
    if (!source.supported()) {
      throw new AppBridgeError('BRIDGE_UNAVAILABLE', '请在 App 中打开本页面。')
    }

    const page = source.getPage()
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutError = new AppBridgeError(
      'BRIDGE_TIMEOUT',
      '页面打开超时，请关闭当前页面后重新进入。',
    )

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
        throw new AppBridgeError(
          'BRIDGE_INVALID_RESPONSE',
          '页面暂时无法打开，请关闭当前页面后重新进入。',
        )
      }
      const { errcode, data } = decoded.output
      if (errcode !== 0) {
        throw new AppBridgeError(
          'NATIVE_ERROR',
          '页面加载失败，请关闭当前页面后重新进入。',
          errcode,
        )
      }
      if (!data?.['access-token']?.trim()) {
        throw new AppBridgeError('AUTH_REQUIRED', '页面暂不可用，请关闭当前页面后重新进入。')
      }
      return data['access-token']
    } catch (error) {
      if (error instanceof BridgeProtocolError) {
        throw new AppBridgeError(
          'BRIDGE_INVALID_RESPONSE',
          '页面暂时无法打开，请关闭当前页面后重新进入。',
        )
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
        throw new AppBridgeError('AUTH_REQUIRED', '页面暂不可用，请关闭当前页面后重新进入。')
      }
      return token
    }
  }

  function readCredentialToken(): string | undefined {
    const token = source.credentialToken?.()
    if (token !== undefined && !token.trim()) {
      throw new AppBridgeError('AUTH_REQUIRED', '页面暂不可用，请关闭当前页面后重新进入。')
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
