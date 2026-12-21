// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vite-plus/test'

describe('boot polyfills on the Chrome 70 floor', () => {
  it('installs a getAnimations shim that ends the popup close wait', async () => {
    expect('getAnimations' in Element.prototype).toBe(false)
    await import('./polyfills')
    expect('getAnimations' in Element.prototype).toBe(true)
    expect(document.body.getAnimations()).toEqual([])
  })

  it('leaves a natively present WeakRef untouched', async () => {
    await import('./polyfills')
    const held = { account: 'probe' }
    expect(new window.WeakRef(held).deref()).toBe(held)
  })

  function hideNativeThrowIfAborted(): PropertyDescriptor | undefined {
    const saved = Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'throwIfAborted')
    Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
    expect('throwIfAborted' in AbortSignal.prototype).toBe(false)
    return saved
  }

  function restoreThrowIfAborted(saved: PropertyDescriptor | undefined): void {
    Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
    if (saved) Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', saved)
  }

  it('defines throwIfAborted when the engine has AbortController but lacks the method', async () => {
    const saved = hideNativeThrowIfAborted()
    try {
      vi.resetModules()
      await import('./polyfills')
      expect('throwIfAborted' in AbortSignal.prototype).toBe(true)
    } finally {
      restoreThrowIfAborted(saved)
    }
  })

  it('throws an Error from throwIfAborted when a signal was aborted without a reason', async () => {
    const saved = hideNativeThrowIfAborted()
    try {
      vi.resetModules()
      await import('./polyfills')
      const controller = new AbortController()
      controller.abort()
      Object.defineProperty(controller.signal, 'reason', { value: undefined, configurable: true })
      expect(() => controller.signal.throwIfAborted()).toThrowError(Error)
    } finally {
      restoreThrowIfAborted(saved)
    }
  })

  it('keeps throwIfAborted silent on a signal that never aborted', async () => {
    const saved = hideNativeThrowIfAborted()
    try {
      vi.resetModules()
      await import('./polyfills')
      const controller = new AbortController()
      expect(() => controller.signal.throwIfAborted()).not.toThrow()
    } finally {
      restoreThrowIfAborted(saved)
    }
  })
})
