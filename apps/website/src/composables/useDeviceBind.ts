import type { WeilaCore } from '@vois/weila-sdk-core'
import { onScopeDispose, shallowRef } from 'vue'
import { safeParse, string } from 'valibot'
import { parseBindFailure } from '~/weila/device-bind'
import { onDeviceBindAnswer, type DeviceBindAnswer } from '~/weila/core'

export type DeviceBindState =
  | { kind: 'idle' }
  | { kind: 'waiting' }
  | { kind: 'accepted'; device: DeviceBindAnswer['device'] }
  | { kind: 'rejected' }
  | { kind: 'failed'; code: number | null; message: string }

export interface UseDeviceBindOptions {
  getCore: () => Pick<WeilaCore, 'weila_bindDevice'> | null
  subscribeAnswer?: (listener: (answer: DeviceBindAnswer) => void) => () => void
}

export function useDeviceBind(options: UseDeviceBindOptions) {
  const subscribe = options.subscribeAnswer ?? onDeviceBindAnswer
  const state = shallowRef<DeviceBindState>({ kind: 'idle' })
  let pending: { code: string } | null = null

  function handleAnswer(answer: DeviceBindAnswer): void {
    if (!pending || answer.verifyCode !== pending.code) return
    pending = null
    if (answer.status === 'accepted') state.value = { kind: 'accepted', device: answer.device }
    else if (answer.status === 'rejected') state.value = { kind: 'rejected' }
    else state.value = { kind: 'idle' }
  }

  const unsubscribe = subscribe(handleAnswer)
  onScopeDispose(() => {
    unsubscribe()
    pending = null
  })

  async function bind(code: string): Promise<void> {
    if (pending) return
    const core = options.getCore()
    if (!core) {
      state.value = { kind: 'failed', code: null, message: '' }
      return
    }
    const current = { code }
    pending = current
    state.value = { kind: 'waiting' }
    try {
      await core.weila_bindDevice(code)
    } catch (error) {
      if (pending !== current) return
      pending = null
      const rejected = safeParse(string(), error)
      const message =
        error instanceof Error ? error.message : rejected.success ? rejected.output : ''
      state.value = { kind: 'failed', ...parseBindFailure(message) }
    }
  }

  function reset(): void {
    pending = null
    state.value = { kind: 'idle' }
  }

  return { state, bind, reset }
}
