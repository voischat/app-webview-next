import fc from 'fast-check'
import { describe, expect, test } from 'vite-plus/test'
import { batteryReading, type BatteryReading } from './battery'

const wireLevel = fc.oneof(
  fc.constantFrom(0, 1, 50, 99, 100, 101, 150),
  fc.integer({ min: -1000, max: 1000 }),
)

describe('batteryReading spec', () => {
  test('maps every integer wire level to exactly one reading', () => {
    fc.assert(
      fc.property(wireLevel, (level) => {
        const expected: BatteryReading | null =
          level <= 0 ? null : level > 100 ? { kind: 'charging' } : { kind: 'level', percent: level }

        expect(batteryReading(level)).toEqual(expected)
      }),
    )
  })
})
