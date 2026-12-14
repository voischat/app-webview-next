// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { isFeatureSimulationEnabled, isWebviewDebug, setFeatureSimulation } from './useWebviewDebug'

afterEach(() => {
  localStorage.clear()
  document.querySelectorAll('script').forEach((script) => script.remove())
})

describe('feature simulation flag', () => {
  it('defaults to enabled', () => {
    expect(isFeatureSimulationEnabled()).toBe(true)
  })

  it('persists off and back on', () => {
    expect(setFeatureSimulation(false)).toBe(true)
    expect(isFeatureSimulationEnabled()).toBe(false)
    expect(setFeatureSimulation(true)).toBe(true)
    expect(isFeatureSimulationEnabled()).toBe(true)
  })
})

describe('isWebviewDebug', () => {
  it('detects the debug client script', () => {
    expect(isWebviewDebug()).toBe(false)

    const script = document.createElement('script')
    script.setAttribute('src', '/__debug/client.js')
    document.head.append(script)

    expect(isWebviewDebug()).toBe(true)
  })
})
