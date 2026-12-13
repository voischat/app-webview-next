// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vite-plus/test'
import type { DebugSimulator } from '@vois/webview-bridge/debug'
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
    clearClipboard() {
      log.push('clearClipboard()')
    },
    state() {
      return {
        calls: [],
        clipboard: '',
        permissions: {},
        location: lastLocation === undefined ? null : lastLocation,
      }
    },
    resetCalls() {},
    call() {},
  }
}

function atUrl(url: string): void {
  window.history.replaceState(null, '', url)
}

afterEach(() => {
  installDebugSimulatorWindow(undefined)
})

function installDebugSimulatorWindow(simulator: DebugSimulator | undefined): void {
  window.__voisBridgeSim__ = simulator
}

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
  test('empty inputs leave every state untouched', () => {
    expect(simScript({})).toEqual({
      location: undefined,
      permissions: {},
      overrides: {},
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

  test('parses permissions, dropping malformed pairs', () => {
    expect(simScript({ 'sim-permissions': 'location:1,camera:0,garbage:x' }).permissions).toEqual({
      location: true,
      camera: false,
    })
  })

  test('maps failure modes to overrides', () => {
    expect(
      simScript({ 'sim-open-session': 'unsupported', 'sim-navigate': 'fail' }).overrides,
    ).toEqual({
      openSession: 'unsupported',
      navigateTo: 'fail',
    })
  })

  test('an unrecognized failure mode keeps the built-in answer', () => {
    expect(simScript({ 'sim-open-session': 'banana' }).overrides).toEqual({})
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
    expect(sim.log).toEqual(['setLocation(null)'])
  })
  test('overrides open-session with the framework unsupported envelope', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-open-session': 'unsupported' }))
    expect(sim.log).toEqual([
      'override(open-session, {"type":"open-session","errcode":-1,"errmsg":"Unsupported type: open-session","data":{}})',
    ])
  })

  test('overrides navigate-to with the native failure envelope', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({ 'sim-navigate': 'fail' }))
    expect(sim.log).toEqual([
      'override(navigate-to, {"errcode":-1,"errmsg":"navigation unavailable","data":{}})',
    ])
  })

  test('empty script leaves the handle untouched', () => {
    const sim = recordingSimulator()
    applySimScript(sim, simScript({}))
    expect(sim.log).toEqual([])
  })
})

describe('installDebugSimulator', () => {
  test('scripts inputs from the live URL', () => {
    const sim = recordingSimulator()
    atUrl('/?sim-permissions=location:1')
    installDebugSimulator(sim)
    expect(sim.log).toEqual(['setPermissions({"location":true})'])
  })

  test('hangs the handle on the documented window key', () => {
    const sim = recordingSimulator()
    atUrl('/')
    installDebugSimulator(sim)
    expect(window.__voisBridgeSim__).toBe(sim)
  })
})

describe('replaySimScript', () => {
  test('applies inputs from a URL the SPA navigated to', () => {
    const sim = recordingSimulator()
    atUrl('/')
    installDebugSimulator(sim)
    expect(sim.log).toEqual([])

    atUrl('/permission-test?sim-permissions=location:1,camera:0')
    replaySimScript()
    expect(sim.log).toEqual(['setPermissions({"location":true,"camera":false})'])
  })

  test('a later route without sim inputs changes nothing', () => {
    const sim = recordingSimulator()
    atUrl('/?sim-location=22.63,114.07')
    installDebugSimulator(sim)
    sim.log.length = 0

    atUrl('/devices')
    replaySimScript()
    expect(sim.log).toEqual([])
  })

  test('without a handle it does nothing', () => {
    atUrl('/?sim-location=22.63,114.07')
    expect(() => replaySimScript()).not.toThrow()
  })
})
