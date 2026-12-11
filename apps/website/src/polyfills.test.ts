// @vitest-environment jsdom
import { describe, expect, it } from 'vite-plus/test'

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
})
