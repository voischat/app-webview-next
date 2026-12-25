// @vitest-environment jsdom
import { useQueryCache } from '@pinia/colada'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { loginState, type DeviceBindAnswer } from '~/weila/core'
import type { DeviceBindDevice } from '~/weila/device-bind'
import BindPage from './bind.vue'

const mocks = vi.hoisted(() => {
  const bindCalls: string[] = []
  return {
    startCalls: 0,
    bindCalls,
    bindHandler: async (_code: string): Promise<number> => 1,
    answerListeners: new Set<(answer: DeviceBindAnswer) => void>(),
  }
})

const navigation = vi.hoisted(() => ({ goBack: vi.fn() }))

vi.mock('~/composables/usePageBack', () => ({
  usePageBack: () => navigation,
}))

vi.mock('~/weila/core', async () => {
  const { shallowRef } = await import('vue')
  return {
    loginState: shallowRef({ kind: 'ready' }),
    startWeilaSession: async () => {
      mocks.startCalls += 1
    },
    getCore: () => ({
      weila_bindDevice: (code: string) => {
        mocks.bindCalls.push(code)
        return mocks.bindHandler(code)
      },
    }),
    onDeviceBindAnswer: (listener: (answer: DeviceBindAnswer) => void) => {
      mocks.answerListeners.add(listener)
      return () => {
        mocks.answerListeners.delete(listener)
      }
    },
  }
})

function deviceInfo(overrides: Partial<DeviceBindDevice> = {}): DeviceBindDevice {
  return { userId: 77, extensionType: 0, ...overrides }
}

function emitAnswer(answer: DeviceBindAnswer): void {
  for (const listener of mocks.answerListeners) listener(answer)
}

let mounted: MountedPage | null = null

beforeEach(() => {
  mocks.startCalls = 0
  mocks.bindCalls.length = 0
  mocks.bindHandler = async () => 1
  mocks.answerListeners.clear()
  navigation.goBack.mockReset()
  loginState.value = { kind: 'ready' }
})

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

async function mountBind(): Promise<MountedPage> {
  mounted = await mountPage(BindPage, {
    path: '/devices/bind',
    url: '/devices/bind',
    name: '/devices/bind',
  })
  await flush()
  return mounted
}

function boxes(host: HTMLElement): HTMLInputElement[] {
  return Array.from(host.querySelectorAll<HTMLInputElement>('input'))
}

async function enterCode(host: HTMLElement, code: string): Promise<void> {
  const inputs = boxes(host)
  for (const [index, digit] of Array.from(code).entries()) {
    const input = inputs[index]
    if (!input) break
    input.focus()
    input.value = digit
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flush()
  }
}

function submitButton(host: HTMLElement): HTMLButtonElement | null {
  return host.querySelector<HTMLButtonElement>('button[type="submit"]')
}

function alertText(host: HTMLElement): string {
  return host.querySelector('[role="alert"]')?.textContent ?? ''
}

describe('device bind page', () => {
  it('renders the pairing form for a ready session', async () => {
    const { host } = await mountBind()

    expect(mocks.startCalls).toBe(1)
    expect(host.querySelector('header')?.textContent).toContain('Pairing code')
    expect(host.querySelector('main h2')?.textContent).toBe('Manual setup')
    expect(boxes(host)).toHaveLength(6)
    expect(host.querySelector('main')?.textContent).toContain(
      'Enter the 6-digit pairing code shown on the device.',
    )
    expect(submitButton(host)?.textContent).toContain('Pair')
    expect(document.activeElement).toBe(boxes(host)[0])
  })

  it('shows the retry state when the sdk has no credentials', async () => {
    loginState.value = { kind: 'failed', reason: 'no-credentials' }
    const { host } = await mountBind()

    expect(host.querySelector('main')?.textContent).toContain('Pairing unavailable')
    expect(host.querySelector('main')?.textContent).toContain(
      'Pairing is not available in this build.',
    )
    expect(boxes(host)).toHaveLength(0)

    host.querySelector<HTMLButtonElement>('main button')?.click()
    await flush()

    expect(mocks.startCalls).toBe(2)
  })

  it('gives the recovery action press feedback', async () => {
    loginState.value = { kind: 'failed', reason: 'no-credentials' }
    const { host } = await mountBind()

    expect(host.querySelector<HTMLButtonElement>('main button')?.classList.contains('press')).toBe(
      true,
    )
  })

  it('rejects an incomplete code before calling the sdk', async () => {
    const { host } = await mountBind()

    await enterCode(host, '12')
    await flush()
    submitButton(host)?.click()
    await flush()

    expect(mocks.bindCalls).toEqual([])
    expect(alertText(host)).toBe('Incomplete device pairing code.')
    expect(boxes(host).every((box) => box.getAttribute('aria-invalid') === 'true')).toBe(true)
    expect(host.querySelectorAll('.code-box-frame-invalid')).toHaveLength(6)
    expect(document.activeElement).toBe(boxes(host)[2])
  })

  it('sends the code, waits for approval, and returns to refresh the device list on accept', async () => {
    let resolveBind: ((value: number) => void) | undefined
    mocks.bindHandler = () =>
      new Promise<number>((resolve) => {
        resolveBind = resolve
      })
    const { host, app } = await mountBind()
    const cache = app.runWithContext(() => useQueryCache())
    cache.setQueryData(['device-management', 'devices'], [{ userId: 1 }])

    await enterCode(host, '123456')
    await flush()
    submitButton(host)?.click()
    await flush()

    expect(mocks.bindCalls).toEqual(['123456'])
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Waiting for device approval…',
    )
    expect(boxes(host).every((box) => box.disabled)).toBe(true)
    expect(submitButton(host)?.disabled).toBe(true)

    emitAnswer({ status: 'accepted', verifyCode: '123456', device: deviceInfo() })
    await flush()
    resolveBind?.(1)
    await flush()

    expect(navigation.goBack).toHaveBeenCalledTimes(1)
    expect(cache.getQueryData(['device-management', 'devices'])).toBeUndefined()
  })

  it('shows the rejected message and allows submitting again', async () => {
    const { host } = await mountBind()

    await enterCode(host, '123456')
    await flush()
    submitButton(host)?.click()
    await flush()

    emitAnswer({ status: 'rejected', verifyCode: '123456', device: deviceInfo() })
    await flush()

    expect(alertText(host)).toBe('Device rejected binding.')
    expect(boxes(host).every((box) => !box.disabled)).toBe(true)
    expect(submitButton(host)?.disabled).toBe(false)

    submitButton(host)?.click()
    await flush()

    expect(mocks.bindCalls).toEqual(['123456', '123456'])
  })

  it('maps the server result code 30 to the localized invalid-code message', async () => {
    mocks.bindHandler = async () => {
      throw new Error('RET_CODE:30-MESSAGE:验证码错误:END')
    }
    const { host } = await mountBind()

    await enterCode(host, '000000')
    await flush()
    submitButton(host)?.click()
    await flush()

    expect(alertText(host)).toBe('Incorrect pairing code.')
    expect(boxes(host).every((box) => box.getAttribute('aria-invalid') === 'true')).toBe(true)
    expect(host.querySelectorAll('.code-box-frame-invalid')).toHaveLength(6)
    expect(document.activeElement).toBe(boxes(host)[5])
  })

  it('falls back to the server message for other errors', async () => {
    mocks.bindHandler = async () => {
      throw new Error('RET_CODE:107-MESSAGE:设备离线:END')
    }
    const { host } = await mountBind()

    await enterCode(host, '123456')
    await flush()
    submitButton(host)?.click()
    await flush()

    expect(alertText(host)).toBe('设备离线')
  })

  it('ignores an answer carrying a different pairing code', async () => {
    const { host, router } = await mountBind()

    await enterCode(host, '123456')
    await flush()
    submitButton(host)?.click()
    await flush()

    emitAnswer({ status: 'accepted', verifyCode: '654321', device: deviceInfo() })
    await flush()

    expect(router.currentRoute.value.path).toBe('/devices/bind')
    expect(navigation.goBack).not.toHaveBeenCalled()
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Waiting for device approval…',
    )
  })

  it('returns to the unavailable state when the session is kicked while waiting', async () => {
    const { host } = await mountBind()

    await enterCode(host, '123456')
    await flush()
    submitButton(host)?.click()
    await flush()

    loginState.value = { kind: 'failed', reason: 'kicked' }
    await flush()

    expect(host.querySelector('main')?.textContent).toContain('Pairing unavailable')
    expect(host.querySelector('main')?.textContent).toContain('The pairing session ended')
    expect(boxes(host)).toHaveLength(0)
  })
})
