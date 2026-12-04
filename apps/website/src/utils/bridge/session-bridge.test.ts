import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  createOpenSession,
  SESSION_TYPES,
  type NativeSessionAnswer,
  type NativeSessionSource,
  type SessionBridge,
} from './session-bridge'

const deviceUserId = 10100464

/** A bridge whose every request is answered by `answer`, with the call recorded. */
function bridgeDouble(answer: () => Promise<NativeSessionAnswer>) {
  const request = vi.fn(answer)
  const bridge: SessionBridge = { request }
  return { bridge, request }
}

function source(
  whenReady: () => Promise<SessionBridge | undefined>,
  supported = () => true,
): NativeSessionSource {
  return { supported, whenReady }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createOpenSession', () => {
  it('opens a one-to-one session through the App', async () => {
    const { bridge, request } = bridgeDouble(() => Promise.resolve({ errcode: 0, errmsg: '' }))
    const open = createOpenSession(source(() => Promise.resolve(bridge)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: true,
    })
    expect(request).toHaveBeenCalledWith('open-session', {
      'session-id': '10100464',
      'session-type': 1,
    })
  })

  it('reports a build that dispatches no handler for the type', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ errcode: -1, errmsg: 'Unsupported type: open-session' }),
    )
    const open = createOpenSession(source(() => Promise.resolve(bridge)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'unsupported',
    })
  })

  it('reports the iOS unknown-action envelope as unsupported', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ success: false, message: 'Unknown action' }),
    )
    const open = createOpenSession(source(() => Promise.resolve(bridge)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'unsupported',
    })
  })

  it('reports another non-zero errcode as a failure', async () => {
    const { bridge } = bridgeDouble(() => Promise.resolve({ errcode: 31, errmsg: 'session gone' }))
    const open = createOpenSession(source(() => Promise.resolve(bridge)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'failed',
    })
  })

  it('reports a malformed answer as a failure', async () => {
    const { bridge } = bridgeDouble(() => Promise.resolve({ errcode: 0 }))
    const open = createOpenSession(source(() => Promise.resolve(bridge)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'failed',
    })
  })

  it('reports a rejected request as a failure', async () => {
    const { bridge } = bridgeDouble(() => Promise.reject(new Error('bridge tore down')))
    const open = createOpenSession(source(() => Promise.resolve(bridge)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'failed',
    })
  })

  it('declines without asking when the environment has no App bridge', async () => {
    const whenReady = vi.fn(() => Promise.resolve(undefined))
    const open = createOpenSession(source(whenReady, () => false))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(whenReady).not.toHaveBeenCalled()
  })

  it('declines when the bridge never arrives', async () => {
    const open = createOpenSession(source(() => Promise.resolve(undefined)))

    await expect(open({ id: deviceUserId, type: SESSION_TYPES.single })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    })
  })

  it('times out when the bridge never becomes ready', async () => {
    vi.useFakeTimers()
    const open = createOpenSession(
      source(() => new Promise<SessionBridge | undefined>(() => {})),
      10_000,
    )

    const opening = open({ id: deviceUserId, type: SESSION_TYPES.single })
    await vi.advanceTimersByTimeAsync(10_000)

    await expect(opening).resolves.toEqual({ ok: false, reason: 'timeout' })
  })

  it('times out when the bridge never answers', async () => {
    vi.useFakeTimers()
    const { bridge } = bridgeDouble(() => new Promise<NativeSessionAnswer>(() => {}))
    const open = createOpenSession(
      source(() => Promise.resolve(bridge)),
      10_000,
    )

    const opening = open({ id: deviceUserId, type: SESSION_TYPES.single })
    await vi.advanceTimersByTimeAsync(10_000)

    await expect(opening).resolves.toEqual({ ok: false, reason: 'timeout' })
  })

  it('carries every native session type', () => {
    expect(SESSION_TYPES).toEqual({
      single: 1,
      group: 2,
      service: 8,
      corpSingle: 17,
      corpGroup: 18,
      corpGroupTmp: 19,
      corpDept: 20,
    })
  })
})
