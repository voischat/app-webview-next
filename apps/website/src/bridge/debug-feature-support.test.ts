// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  loadStoredFeatureOverrides,
  mergeDebugFeatureAnswer,
  setDebugFeatureOverride,
  storeFeatureOverride,
} from './debug-feature-support'
import { featureSupported, setSimulatedFeatureOverrides } from '~/bridge/feature-bridge'
import { APP_FEATURES } from './feature-catalog'

const allTrue = Object.fromEntries(APP_FEATURES.map((key) => [key, true]))

function stubStorage(initial: Record<string, string> = {}): void {
  const map = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  setSimulatedFeatureOverrides({})
})

describe('mergeDebugFeatureAnswer', () => {
  it('passes an answer that already carries features through untouched', () => {
    const response = { errcode: 0, errmsg: '', data: { features: { 'open-session': false } } }
    expect(mergeDebugFeatureAnswer(response)).toBe(response)
  })

  it('passes a non-zero errcode through untouched', () => {
    const response = { errcode: -1, errmsg: 'invalid features', data: {} }
    expect(mergeDebugFeatureAnswer(response)).toBe(response)
  })

  it('passes the native answer through when the debug simulation is off', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'off' })
    const response = { errcode: 0, errmsg: '', data: {} }
    expect(mergeDebugFeatureAnswer(response)).toBe(response)
  })

  it('passes non-object input through untouched', () => {
    expect(mergeDebugFeatureAnswer('garbage')).toBe('garbage')
    expect(mergeDebugFeatureAnswer(null)).toBeNull()
    expect(mergeDebugFeatureAnswer([1, 2])).toEqual([1, 2])
  })

  it('fills every catalog key true when the debug bridge answered without features', () => {
    expect(mergeDebugFeatureAnswer({ errcode: 0, errmsg: '', data: {} })).toEqual({
      errcode: 0,
      errmsg: '',
      data: { features: allTrue },
    })
  })

  it('keeps existing answer fields while filling features', () => {
    expect(
      mergeDebugFeatureAnswer({ errcode: 0, errmsg: 'ok', extra: 'kept', data: { extra: 1 } }),
    ).toEqual({ errcode: 0, errmsg: 'ok', extra: 'kept', data: { extra: 1, features: allTrue } })
  })

  it('fills when data is missing or not an object', () => {
    expect(mergeDebugFeatureAnswer({ errcode: 0, errmsg: '' })).toEqual({
      errcode: 0,
      errmsg: '',
      data: { features: allTrue },
    })
    expect(mergeDebugFeatureAnswer({ errcode: 0, errmsg: '', data: [] })).toEqual({
      errcode: 0,
      errmsg: '',
      data: { features: allTrue },
    })
  })
})

describe('loadStoredFeatureOverrides', () => {
  it('reads catalog boolean overrides from storage', () => {
    stubStorage({
      'vois-feature-overrides': JSON.stringify({ 'open-session': false, 'navigate-to': true }),
    })
    expect(loadStoredFeatureOverrides()).toEqual({ 'open-session': false, 'navigate-to': true })
  })

  it('drops non-catalog keys and non-boolean values', () => {
    stubStorage({
      'vois-feature-overrides': JSON.stringify({
        'open-session': 'yes',
        'navigate-to': true,
        'custom-future-key': false,
      }),
    })
    expect(loadStoredFeatureOverrides()).toEqual({ 'navigate-to': true })
  })

  it('yields an empty map for broken JSON, arrays, and a missing key', () => {
    stubStorage({ 'vois-feature-overrides': 'not json' })
    expect(loadStoredFeatureOverrides()).toEqual({})
    stubStorage({ 'vois-feature-overrides': JSON.stringify(['open-session']) })
    expect(loadStoredFeatureOverrides()).toEqual({})
    stubStorage()
    expect(loadStoredFeatureOverrides()).toEqual({})
  })
})

describe('storeFeatureOverride', () => {
  it('writes one key and removes it on null', () => {
    stubStorage()
    storeFeatureOverride('open-session', false)
    expect(loadStoredFeatureOverrides()).toEqual({ 'open-session': false })
    storeFeatureOverride('open-session', true)
    expect(loadStoredFeatureOverrides()).toEqual({ 'open-session': true })
    storeFeatureOverride('open-session', null)
    expect(loadStoredFeatureOverrides()).toEqual({})
  })

  it('keeps other stored keys while writing', () => {
    stubStorage({ 'vois-feature-overrides': JSON.stringify({ 'navigate-to': false }) })
    storeFeatureOverride('open-session', true)
    expect(loadStoredFeatureOverrides()).toEqual({ 'open-session': true, 'navigate-to': false })
  })
})

describe('setDebugFeatureOverride', () => {
  it('persists the override and applies it to the live feature state', () => {
    stubStorage()
    setDebugFeatureOverride('open-session', false)
    expect(loadStoredFeatureOverrides()).toEqual({ 'open-session': false })
    expect(featureSupported('open-session')).toBe(false)

    setDebugFeatureOverride('open-session', null)
    expect(loadStoredFeatureOverrides()).toEqual({})
    expect(featureSupported('open-session')).toBe(true)
  })
})
