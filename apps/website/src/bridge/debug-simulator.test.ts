// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import type { DebugSimulator } from '@vois/webview-bridge/debug'
import {
  createFeatureSupport,
  featureSupported,
  probeFeatureSupport,
  setSimulatedFeatureOverrides,
} from '~/bridge/feature-bridge'
import {
  applySimScript,
  debugSimInputs,
  installDebugSimulator,
  replaySimScript,
  shouldSimulate,
  simScript,
} from './debug-simulator'

interface RecordingSimulator extends DebugSimulator {
  log: string[]
  lastLocation: { latitude: number; longitude: number } | null | undefined
}

// SAFETY: a test double narrower than DebugSimulator; unused members are
// non-optional on the type but never called in these cases.
function recordingSimulator(): RecordingSimulator {
  const log: string[] = []
  let lastLocation: { latitude: number; longitude: number } | null | undefined = undefined
  let enabled = true
  return {
    log,
    get lastLocation() {
      return lastLocation
    },
    setLocation(point) {
      lastLocation = point
      log.push(`setLocation(${JSON.stringify(point)})`)
    },
    setPermissions(next) {
      log.push(`setPermissions(${JSON.stringify(next)})`)
    },
    override(protocol, answer) {
      log.push(`override(${String(protocol)}, ${JSON.stringify(answer)})`)
    },
    setEnabled(next) {
      enabled = next
      log.push(`setEnabled(${next})`)
    },
    resetScript() {
      log.push('resetScript()')
    },
    clearClipboard() {
      log.push('clearClipboard()')
    },
    state() {
      return {
        enabled,
        calls: [],
        clipboard: '',
        permissions: {},
        location: lastLocation === undefined ? null : lastLocation,
        sessionOpen: false,
      }
    },
    resetCalls() {},
    call() {},
  }
}

function atUrl(url: string): void {
  window.history.replaceState(null, '', url)
}

function stubStorage(initial: Record<string, string> = {}): void {
  const map = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  })
}

const NAVIGATE_UNSUPPORTED =
  'override(navigate-to, {"type":"navigate-to","errcode":-1,"errmsg":"Unsupported type: navigate-to","data":{}})'

beforeEach(async () => {
  await probeFeatureSupport()
})

afterEach(() => {
  vi.unstubAllGlobals()
  window.__voisBridgeSim__ = undefined
  setSimulatedFeatureOverrides({})
})

describe('debugSimInputs', () => {
  test('reads sim keys from the outer search', () => {
    expect(debugSimInputs('?sim-location=22.63,114.07&x=1', '#/devices')).toEqual({
      'sim-location': '22.63,114.07',
    })
  })

  test('reads sim keys from the hash query', () => {
    expect(debugSimInputs('', '#/map?sim-navigate=unsupported')).toEqual({
      'sim-navigate': 'unsupported',
    })
  })

  test('hash query wins over the outer search', () => {
    expect(debugSimInputs('?sim-open-session=fail', '#/p?sim-open-session=unsupported')).toEqual({
      'sim-open-session': 'unsupported',
    })
  })

  test('ignores non-sim keys', () => {
    expect(debugSimInputs('?login-id=456&capture=bridge', '#/x')).toEqual({})
  })
})

describe('shouldSimulate', () => {
  test('defaults to on', () => {
    expect(shouldSimulate('', '#/')).toBe(true)
    expect(shouldSimulate('?login-id=456', '#/devices')).toBe(true)
  })

  test('sim=0 in either layer opts out', () => {
    expect(shouldSimulate('?sim=0', '#/')).toBe(false)
    expect(shouldSimulate('', '#/devices?sim=0')).toBe(false)
  })
})

describe('simScript', () => {
  test('defaults navigate-to to unsupported so the H5 fallback runs', () => {
    expect(simScript({})).toEqual({
      location: undefined,
      permissions: {},
      overrides: { navigateTo: 'unsupported' },
      features: {},
    })
  })

  test('parses the location fix', () => {
    expect(simScript({ 'sim-location': '22.63,114.07' }).location).toEqual({
      latitude: 22.63,
      longitude: 114.07,
    })
  })

  test('sim-noloc wins over sim-location', () => {
    expect(simScript({ 'sim-location': '22.63,114.07', 'sim-noloc': '1' }).location).toBeNull()
  })

  test('an invalid coordinate leaves the location untouched', () => {
    expect(simScript({ 'sim-location': '91,200' }).location).toBeUndefined()
    expect(simScript({ 'sim-location': 'abc' }).location).toBeUndefined()
  })

  test('parses permissions and features, dropping malformed pairs', () => {
    expect(simScript({ 'sim-permissions': 'location:1,camera:0,garbage:x' }).permissions).toEqual({
      location: true,
      camera: false,
    })
    expect(simScript({ 'sim-features': 'open-session:0,navigate-to:1' }).features).toEqual({
      'open-session': false,
      'navigate-to': true,
    })
  })

  test('maps failure modes to overrides', () => {
    expect(
      simScript({ 'sim-open-session': 'unsupported', 'sim-navigate': 'fail' }).overrides,
    ).toEqual({ openSession: 'unsupported', navigateTo: 'fail' })
  })

  test('an unrecognized open-session mode keeps the built-in answer', () => {
    expect(simScript({ 'sim-open-session': 'banana' }).overrides).toEqual({
      navigateTo: 'unsupported',
    })
  })

  test('sim-navigate=success restores the simulated native success answer', () => {
    expect(simScript({ 'sim-navigate': 'success' }).overrides.navigateTo).toBe('success')
  })

  test('an unrecognized sim-navigate value falls back to unsupported', () => {
    expect(simScript({ 'sim-navigate': 'banana' }).overrides.navigateTo).toBe('unsupported')
  })
})

describe('applySimScript', () => {
  test('scripts the location fix onto the handle', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-location': '22.63,114.07' }))
    expect(sim.lastLocation).toEqual({ latitude: 22.63, longitude: 114.07 })
  })

  test('sim-noloc pins the no-fix state even with a coordinate present', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-location': '22.63,114.07', 'sim-noloc': '1' }))
    expect(sim.lastLocation).toBeNull()
    expect(sim.log).toEqual(['setLocation(null)', NAVIGATE_UNSUPPORTED])
  })

  test('overrides open-session with the framework unsupported envelope', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-open-session': 'unsupported' }))
    expect(sim.log).toEqual([
      'override(open-session, {"type":"open-session","errcode":-1,"errmsg":"Unsupported type: open-session","data":{}})',
      NAVIGATE_UNSUPPORTED,
    ])
  })

  test('overrides navigate-to with the native failure envelope', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-navigate': 'fail' }))
    expect(sim.log).toEqual([
      'override(navigate-to, {"errcode":-1,"errmsg":"navigation unavailable","data":{}})',
    ])
  })

  test('overrides navigate-to with the native success envelope when asked', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-navigate': 'success' }))
    expect(sim.log).toEqual([
      'override(navigate-to, {"type":"navigate-to","errcode":0,"errmsg":"","data":{}})',
    ])
  })

  test('an empty script still scripts navigate-to as unsupported', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({}))
    expect(sim.log).toEqual([NAVIGATE_UNSUPPORTED])
  })
})

describe('replaySimScript', () => {
  test('resets stale scripting and enables the simulator for a plain route', () => {
    const sim = recordingSimulator()
    atUrl('/')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(sim.log).toEqual(['resetScript()', 'setEnabled(true)', NAVIGATE_UNSUPPORTED])
  })

  test('scripts non-reset state again after the reset on every replay', () => {
    const sim = recordingSimulator()
    atUrl('/?sim-permissions=location:1')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(sim.log).toEqual([
      'resetScript()',
      'setEnabled(true)',
      'setPermissions({"location":true})',
      NAVIGATE_UNSUPPORTED,
    ])
  })

  test('sim=0 disables the simulator mid-session', () => {
    const sim = recordingSimulator()
    atUrl('/#/x?sim=0')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(sim.log).toEqual(['resetScript()', 'setEnabled(false)', NAVIGATE_UNSUPPORTED])
  })

  test('without a handle it does nothing', () => {
    atUrl('/?sim-location=22.63,114.07')
    expect(() => replaySimScript()).not.toThrow()
  })

  test('sim-features scripts the app-side feature state', () => {
    const sim = recordingSimulator()
    atUrl('/#/devices?sim-features=open-session:0')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(featureSupported('open-session')).toBe(false)
    expect(featureSupported('navigate-to')).toBe(true)
  })

  test('a probe result settling after the override keeps the scripted value', async () => {
    setSimulatedFeatureOverrides({ 'open-session': false })
    const support = createFeatureSupport({
      supported: () => true,
      whenReady: async () => ({
        request: async () => ({
          errcode: 0,
          errmsg: '',
          data: { features: { 'open-session': true, 'navigate-to': true } },
        }),
      }),
    })
    await support.probe()
    expect(support.supported('open-session')).toBe(false)
    expect(support.supported('navigate-to')).toBe(true)
  })

  test('a later route without sim-features restores the all-granted default', () => {
    const sim = recordingSimulator()
    atUrl('/?sim-features=open-session:0')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(featureSupported('open-session')).toBe(false)

    atUrl('/#/devices')
    replaySimScript()
    expect(featureSupported('open-session')).toBe(true)
  })

  test('replay merges persisted UI overrides with the URL script, URL winning per key', () => {
    const sim = recordingSimulator()
    stubStorage({
      'vois-feature-overrides': JSON.stringify({ 'open-session': false, 'navigate-to': true }),
    })
    atUrl('/?sim-features=open-session:1')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(featureSupported('open-session')).toBe(true)
    expect(featureSupported('navigate-to')).toBe(true)
  })

  test('a later route keeps persisted UI keys and drops scripted ones', () => {
    const sim = recordingSimulator()
    stubStorage({
      'vois-feature-overrides': JSON.stringify({ 'navigate-to': false }),
    })
    atUrl('/?sim-features=open-session:0')
    window.__voisBridgeSim__ = sim
    replaySimScript()
    expect(featureSupported('open-session')).toBe(false)
    expect(featureSupported('navigate-to')).toBe(false)

    atUrl('/#/devices')
    replaySimScript()
    expect(featureSupported('open-session')).toBe(true)
    expect(featureSupported('navigate-to')).toBe(false)
  })
})

describe('installDebugSimulator', () => {
  test('scripts inputs from the live URL and hangs the handle on the window key', () => {
    const sim = recordingSimulator()
    atUrl('/?sim-permissions=location:1')
    installDebugSimulator(sim)
    expect(window.__voisBridgeSim__).toBe(sim)
    expect(sim.log).toEqual([
      'resetScript()',
      'setEnabled(true)',
      'setPermissions({"location":true})',
      NAVIGATE_UNSUPPORTED,
    ])
  })
})
