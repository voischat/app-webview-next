import type { DebugSimulator } from '@vois/webview-bridge/debug'
import { setSimulatedFeatureOverrides } from '~/bridge/feature-bridge'
import { loadStoredFeatureOverrides } from './debug-feature-support'

const SIM_KEYS = [
  'sim-location',
  'sim-noloc',
  'sim-permissions',
  'sim-open-session',
  'sim-navigate',
  'sim-features',
] as const

type SimKey = (typeof SIM_KEYS)[number]

export type SimInputs = Partial<Record<SimKey, string>>

export interface SimPermissions {
  [group: string]: boolean
}

export const SIM_WINDOW_KEY = '__voisBridgeSim__'

declare global {
  interface Window {
    __voisBridgeSim__?: DebugSimulator
  }
}

function firstSimValue(search: string, hash: string, key: SimKey): string | undefined {
  const hashSeparator = hash.indexOf('?')
  const hashQuery =
    hashSeparator >= 0 ? new URLSearchParams(hash.slice(hashSeparator + 1)) : undefined
  return hashQuery?.get(key) ?? new URLSearchParams(search).get(key) ?? undefined
}

export function debugSimInputs(search: string, hash: string): SimInputs {
  const pairs = SIM_KEYS.flatMap((key) => {
    const value = firstSimValue(search, hash, key)
    return value === undefined ? [] : [[key, value] as const]
  })
  return Object.fromEntries(pairs)
}

export function shouldSimulate(search: string, hash: string): boolean {
  const layers = [new URLSearchParams(search)]
  const separator = hash.indexOf('?')
  if (separator >= 0) layers.push(new URLSearchParams(hash.slice(separator + 1)))
  return !layers.some((layer) => layer.get('sim') === '0')
}

export type NavigateSimMode = 'unsupported' | 'fail' | 'success'

export interface SimScript {
  location: { latitude: number; longitude: number } | null | undefined
  permissions: Record<string, boolean>
  overrides: { openSession?: string; navigateTo?: NavigateSimMode }
  features: Record<string, boolean>
}

interface UnsupportedEnvelope {
  type: string
  errcode: -1
  errmsg: string
  data: Record<string, never>
}

const unsupportedEnvelope = (type: string): UnsupportedEnvelope => ({
  type,
  errcode: -1,
  errmsg: `Unsupported type: ${type}`,
  data: {},
})

interface NativeFailureEnvelope {
  errcode: -1
  errmsg: string
  data: Record<string, never>
}

const nativeFailure = (errmsg: string): NativeFailureEnvelope => ({
  errcode: -1,
  errmsg,
  data: {},
})

interface NativeSuccessEnvelope {
  type: string
  errcode: 0
  errmsg: ''
  data: Record<string, never>
}

const nativeSuccess = (type: string): NativeSuccessEnvelope => ({
  type,
  errcode: 0,
  errmsg: '',
  data: {},
})

function parseSimPoint(value: string): { latitude: number; longitude: number } | undefined {
  const [lat, lng] = value.split(',').map((part) => Number(part.trim()))
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return undefined
  }
  return { latitude: lat, longitude: lng }
}

function parseSimFlags(value: string): SimPermissions {
  const pairs = value.split(',').flatMap((pair) => {
    const [name, flag] = pair.split(':')
    if (!name || (flag !== '0' && flag !== '1')) return []
    return [[name.trim(), flag === '1'] as const]
  })
  return Object.fromEntries(pairs)
}

export function simScript(inputs: SimInputs): SimScript {
  const script: SimScript = {
    location: undefined,
    permissions: {},
    overrides: {},
    features: {},
  }

  const requested =
    inputs['sim-location'] === undefined ? undefined : parseSimPoint(inputs['sim-location']!)
  script.location = inputs['sim-noloc'] !== undefined ? null : requested

  if (inputs['sim-permissions'] !== undefined) {
    script.permissions = parseSimFlags(inputs['sim-permissions']!)
  }

  if (inputs['sim-features'] !== undefined) {
    script.features = parseSimFlags(inputs['sim-features']!)
  }

  const openSession = inputs['sim-open-session']
  if (openSession === 'unsupported') script.overrides.openSession = 'unsupported'
  else if (openSession === 'fail') script.overrides.openSession = 'fail'

  const navigate = inputs['sim-navigate']
  if (navigate === 'fail') script.overrides.navigateTo = 'fail'
  else if (navigate === 'success') script.overrides.navigateTo = 'success'
  else script.overrides.navigateTo = 'unsupported'

  return script
}

export function applySimScript(simulator: DebugSimulator, script: SimScript): void {
  if (script.location !== undefined) simulator.setLocation(script.location)

  if (Object.keys(script.permissions).length > 0) simulator.setPermissions(script.permissions)

  if (script.overrides.openSession === 'unsupported') {
    simulator.override('open-session', unsupportedEnvelope('open-session'))
  } else if (script.overrides.openSession === 'fail') {
    simulator.override('open-session', nativeFailure('session unavailable'))
  }

  if (script.overrides.navigateTo === 'fail') {
    simulator.override('navigate-to', nativeFailure('navigation unavailable'))
  } else if (script.overrides.navigateTo === 'success') {
    simulator.override('navigate-to', nativeSuccess('navigate-to'))
  } else if (script.overrides.navigateTo === 'unsupported') {
    simulator.override('navigate-to', unsupportedEnvelope('navigate-to'))
  }
}

export function installDebugSimulator(simulator: DebugSimulator): void {
  window.__voisBridgeSim__ = simulator
  replaySimScript()
}

export function replaySimScript(): void {
  const simulator = window.__voisBridgeSim__
  if (!simulator) return
  const search = window.location.search
  const hash = window.location.hash
  simulator.resetScript()
  simulator.setEnabled(shouldSimulate(search, hash))
  const script = simScript(debugSimInputs(search, hash))
  applySimScript(simulator, script)
  setSimulatedFeatureOverrides({ ...loadStoredFeatureOverrides(), ...script.features })
}
