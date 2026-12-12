import { readFileSync } from 'node:fs'
import { expect, test } from 'vite-plus/test'

const source = readFileSync(new URL('./debug-client-bridge.js', import.meta.url), 'utf8')

test('bridge debug client avoids syntax Chrome 70 cannot parse', () => {
  expect(source).not.toMatch(/\?\.(?!\d)/)
  expect(source).not.toMatch(/\?\?/)
  expect(source).not.toContain('globalThis')
})

test('bridge debug client keeps the debug marker and event channel', () => {
  expect(source).toContain('/__debug/events')
  expect(source).toContain('🟢 WebView debug connected')
  expect(source).toContain("'vois-webview-debug'")
  expect(source).toContain(".get('capture') === 'bridge'")
})

test('diag capture lives outside the bridge branch and is absent from it', () => {
  const bridgeBranch = source.slice(
    source.indexOf('function captureBridge'),
    source.indexOf('var mode'),
  )
  expect(bridgeBranch).not.toMatch(
    /pointerdown|touchstart|unhandledrejection|__voisDiagEmitError|window\.onerror/,
  )

  expect(source).toMatch(/if \(mode === 'bridge'\) captureBridge\(\)\s*else \{\s*runFullClient/)
  expect(source).toContain('installDiagCapture()')
  expect(source).toContain('var TRAIL_LIMIT = 30')
  expect(source).toContain('var ERROR_TRAIL_LIMIT = 20')
  expect(source).toContain('var SCROLL_THROTTLE_MS = 300')
  expect(source).toContain("'pointercancel'")
})
