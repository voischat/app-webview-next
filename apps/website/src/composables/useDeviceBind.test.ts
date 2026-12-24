import { describe, expect, it, vi } from 'vite-plus/test'
import { effectScope } from 'vue'
import type { DeviceBindAnswer } from '~/weila/core'
import type { DeviceBindDevice } from '~/weila/device-bind'
import { useDeviceBind } from './useDeviceBind'

vi.mock('~/weila/core', () => ({
  onDeviceBindAnswer: () => () => {},
}))

function bindDevice(overrides: Partial<DeviceBindDevice> = {}): DeviceBindDevice {
  return { userId: 77, extensionType: 0, ...overrides }
}

interface SetupOptions {
  bindDevice?: (code: string) => Promise<number>
  hasCore?: boolean
}

function setup(options: SetupOptions = {}) {
  const bindDeviceSpy = vi.fn(options.bindDevice ?? (async () => 1))
  const unsubscribe = vi.fn()
  const scope = effectScope()
  let answerListener: ((answer: DeviceBindAnswer) => void) | null = null
  const hasCore = options.hasCore ?? true
  const api = scope.run(() =>
    useDeviceBind({
      getCore: () => (hasCore ? { weila_bindDevice: bindDeviceSpy } : null),
      subscribeAnswer: (listener) => {
        answerListener = listener
        return unsubscribe
      },
    }),
  )
  if (!api) throw new Error('effect scope did not run')
  return {
    ...api,
    bindDeviceSpy,
    unsubscribe,
    scope,
    answer: (value: DeviceBindAnswer) => answerListener?.(value),
  }
}

describe('useDeviceBind', () => {
  it('waits for a matching device answer and reports the device', async () => {
    const { state, bind, bindDeviceSpy, answer } = setup()
    const device = bindDevice()

    await bind('123456')

    expect(bindDeviceSpy).toHaveBeenCalledWith('123456')
    expect(state.value).toEqual({ kind: 'waiting' })

    answer({ status: 'accepted', verifyCode: '123456', device })

    expect(state.value).toEqual({ kind: 'accepted', device })
  })

  it('ignores answers for another pairing code', async () => {
    const { state, bind, answer } = setup()
    void bind('123456')

    answer({ status: 'accepted', verifyCode: '654321', device: bindDevice() })

    expect(state.value).toEqual({ kind: 'waiting' })
  })

  it('keeps the accepted answer when the request resolves afterwards', async () => {
    let resolveBind: ((extensionState: number) => void) | undefined
    const bindDeviceImpl = (): Promise<number> =>
      new Promise<number>((resolve) => {
        resolveBind = resolve
      })
    const { state, bind, answer } = setup({ bindDevice: bindDeviceImpl })
    const device = bindDevice()

    void bind('123456')
    answer({ status: 'accepted', verifyCode: '123456', device })
    resolveBind?.(1)
    await Promise.resolve()

    expect(state.value).toEqual({ kind: 'accepted', device })
  })

  it('maps a server rejection to the parsed result code and message', async () => {
    const { state, bind } = setup({
      bindDevice: async () => {
        throw new Error('RET_CODE:30-MESSAGE:验证码错误:END')
      },
    })

    await bind('000000')

    expect(state.value).toEqual({ kind: 'failed', code: 30, message: '验证码错误' })
  })

  it('keeps a plain string rejection message', async () => {
    const { state, bind } = setup({
      bindDevice: () => Promise.reject('绑定设备消息创建失败:1'),
    })

    await bind('123456')

    expect(state.value).toEqual({ kind: 'failed', code: null, message: '绑定设备消息创建失败:1' })
  })

  it('reports a rejected answer and allows submitting again', async () => {
    const { state, bind, answer } = setup()
    void bind('123456')

    answer({ status: 'rejected', verifyCode: '123456', device: bindDevice() })
    expect(state.value).toEqual({ kind: 'rejected' })

    await bind('123456')
    expect(state.value).toEqual({ kind: 'waiting' })
  })

  it('returns to idle when the device ignores the request', async () => {
    const { state, bind, answer } = setup()
    void bind('123456')

    answer({ status: 'ignored', verifyCode: '123456', device: bindDevice() })

    expect(state.value).toEqual({ kind: 'idle' })
  })

  it('ignores a second request while one is waiting', async () => {
    const { bind, bindDeviceSpy } = setup({
      bindDevice: () => new Promise<number>(() => {}),
    })

    void bind('123456')
    void bind('654321')

    expect(bindDeviceSpy).toHaveBeenCalledTimes(1)
    expect(bindDeviceSpy).toHaveBeenCalledWith('123456')
  })

  it('drops a pending request on reset', async () => {
    const { state, bind, answer, reset } = setup()
    void bind('123456')

    reset()
    answer({ status: 'accepted', verifyCode: '123456', device: bindDevice() })

    expect(state.value).toEqual({ kind: 'idle' })
  })

  it('fails without a core', async () => {
    const { state, bind } = setup({ hasCore: false })

    await bind('123456')

    expect(state.value).toEqual({ kind: 'failed', code: null, message: '' })
  })

  it('unsubscribes when the scope is disposed', () => {
    const { scope, unsubscribe } = setup()

    scope.stop()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
