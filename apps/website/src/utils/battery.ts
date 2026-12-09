export type BatteryReading = { kind: 'level'; percent: number } | { kind: 'charging' }

/**
 * The API reports `0` for an expired reading rather than an empty battery, and a
 * reading above 100 while the device charges, so neither can print as a percentage.
 */
export function batteryReading(level: number): BatteryReading | null {
  if (level <= 0) return null
  if (level > 100) return { kind: 'charging' }
  return { kind: 'level', percent: level }
}
