// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'

const mocks = vi.hoisted(() => ({
  go: vi.fn(),
  closePage: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ go: mocks.go }),
}))

vi.mock('~/bridge/close-page-bridge', () => ({ closePage: mocks.closePage }))

import { markSessionStart, rememberSessionLocation, usePageBack } from './usePageBack'

describe('page back session start', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mocks.go.mockReset()
    mocks.closePage.mockReset()
  })

  it('keeps counting the document pages after a reload of a deep entry', () => {
    window.history.replaceState({ back: null, position: 0 }, '', '#/devices')
    markSessionStart()
    window.history.replaceState({ back: '/devices', position: 2 }, '', '#/devices/7/track')
    rememberSessionLocation()

    markSessionStart()
    usePageBack().goBack(2)

    expect(mocks.go).toHaveBeenCalledWith(-2)
    expect(mocks.closePage).not.toHaveBeenCalled()
  })

  it('starts a new session when another document loads into the same tab', () => {
    window.history.replaceState({ back: null, position: 0 }, '', '#/devices')
    markSessionStart()
    window.history.replaceState({ back: '/devices', position: 2 }, '', '#/devices/7/track')
    rememberSessionLocation()

    window.history.replaceState({ back: null, position: 2 }, '', '#/test-tools')
    markSessionStart()
    window.history.replaceState({ back: '/test-tools', position: 3 }, '', '#/test-tools/next')
    rememberSessionLocation()
    usePageBack().goBack(2)

    expect(mocks.go).toHaveBeenCalledWith(-1)
    expect(mocks.closePage).not.toHaveBeenCalled()
  })

  it('keeps query parameters out of the stored session location', () => {
    window.history.replaceState(
      { back: null, position: 0 },
      '',
      '/?access-token=secret-token#/devices?login-id=441&token=secret-two',
    )
    markSessionStart()

    const stored = Array.from({ length: sessionStorage.length }, (_, index) =>
      sessionStorage.getItem(sessionStorage.key(index) ?? ''),
    )
    expect(stored.join(' ')).not.toContain('secret')
    expect(stored.join(' ')).not.toContain('login-id')
  })
})
