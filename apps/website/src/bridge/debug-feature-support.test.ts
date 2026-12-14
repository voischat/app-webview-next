import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { mergeDebugFeatureAnswer } from './debug-feature-support'
import { APP_FEATURES } from './feature-catalog'

const allTrue = Object.fromEntries(APP_FEATURES.map((key) => [key, true]))

afterEach(() => {
  vi.unstubAllGlobals()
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
