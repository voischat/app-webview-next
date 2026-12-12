// @vitest-environment jsdom
import type { WebviewBridge } from '@vois/webview-bridge'
import {
  BRIDGE_DEBUG_EVENT_NAME,
  type BridgeDebugEvent,
} from 'vite-plugin-vois-webview-debug/bridge'
import { expect, onTestFinished, test } from 'vite-plus/test'
import { mirrored } from './useWebviewBridge'

const UNSUPPORTED_ANSWER = { errcode: -1, errmsg: 'Unsupported type: get-feature-support' }

function captureEvents(): BridgeDebugEvent[] {
  const events: BridgeDebugEvent[] = []
  const listener = (event: Event) => {
    if (event instanceof CustomEvent) events.push(event.detail)
  }
  window.addEventListener(BRIDGE_DEBUG_EVENT_NAME, listener)
  onTestFinished(() => window.removeEventListener(BRIDGE_DEBUG_EVENT_NAME, listener))
  return events
}

function fakeNative(answer: { errcode: number; errmsg: string }): WebviewBridge {
  const stub = {
    send() {},
    request: () => Promise.resolve(answer),
  }
  // SAFETY: the wrapper only calls send/request; this stub answers requests with `answer`.
  return stub as never
}

function receivesOf(events: BridgeDebugEvent[]): BridgeDebugEvent[] {
  return events.filter((event) => event.direction === 'receive')
}

test('identical receives emit one line immediately and the merged line after the interval', async () => {
  const events = captureEvents()
  const wrapped = mirrored(fakeNative(UNSUPPORTED_ANSWER), 10)

  await wrapped.request('get-feature-support', {})
  await wrapped.request('get-feature-support', {})
  expect(receivesOf(events)).toHaveLength(1)
  expect(receivesOf(events)[0]).toMatchObject({
    protocol: 'get-feature-support',
    repeatCount: 1,
    data: UNSUPPORTED_ANSWER,
  })

  await new Promise((resolve) => setTimeout(resolve, 40))
  const merged = receivesOf(events)
  expect(merged).toHaveLength(2)
  expect(merged[1]).toMatchObject({
    protocol: 'get-feature-support',
    repeatCount: 2,
    data: UNSUPPORTED_ANSWER,
  })
})

test('a different receive flushes the pending repeat count immediately', async () => {
  const events = captureEvents()
  const wrapped = mirrored(fakeNative(UNSUPPORTED_ANSWER), 10_000)

  await wrapped.request('get-feature-support', {})
  await wrapped.request('get-feature-support', {})
  await wrapped.request('get-page-params', { params: [] })

  const merged = receivesOf(events)
  expect(merged).toHaveLength(3)
  expect(merged[1]).toMatchObject({ protocol: 'get-feature-support', repeatCount: 2 })
  expect(merged[2]).toMatchObject({ protocol: 'get-page-params', repeatCount: 1 })
})

test('pagehide flushes a pending repeat, and send lines never coalesce', async () => {
  const events = captureEvents()
  const wrapped = mirrored(fakeNative(UNSUPPORTED_ANSWER), 10_000)

  wrapped.send('close-page')
  wrapped.send('close-page')
  await wrapped.request('get-feature-support', {})
  await wrapped.request('get-feature-support', {})

  const sends = events.filter((event) => event.direction === 'send')
  expect(sends.filter((event) => event.protocol === 'close-page')).toHaveLength(2)
  expect(sends.some((event) => JSON.stringify(event).includes('repeatCount'))).toBe(false)
  expect(receivesOf(events)).toHaveLength(1)

  window.dispatchEvent(new Event('pagehide'))
  const merged = receivesOf(events)
  expect(merged).toHaveLength(2)
  expect(merged[1]).toMatchObject({ protocol: 'get-feature-support', repeatCount: 2 })
})
