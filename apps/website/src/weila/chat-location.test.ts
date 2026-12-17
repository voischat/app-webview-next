import { describe, expect, it } from 'vite-plus/test'
import { isValidLocation } from './chat-location'

describe('isValidLocation', () => {
  it('accepts coordinates inside the latitude and longitude bounds', () => {
    expect(isValidLocation({ latitude: 30.274085, longitude: 120.15507 })).toBe(true)
    expect(isValidLocation({ latitude: -90, longitude: -180 })).toBe(true)
    expect(isValidLocation({ latitude: 90, longitude: 180 })).toBe(true)
  })

  it('rejects coordinates outside the latitude or longitude bounds', () => {
    expect(isValidLocation({ latitude: 90.1, longitude: 120 })).toBe(false)
    expect(isValidLocation({ latitude: -90.1, longitude: 120 })).toBe(false)
    expect(isValidLocation({ latitude: 30, longitude: 180.1 })).toBe(false)
    expect(isValidLocation({ latitude: 30, longitude: -180.1 })).toBe(false)
  })

  it('rejects NaN and infinite coordinates', () => {
    expect(isValidLocation({ latitude: Number.NaN, longitude: 120 })).toBe(false)
    expect(isValidLocation({ latitude: 30, longitude: Number.POSITIVE_INFINITY })).toBe(false)
  })
})
