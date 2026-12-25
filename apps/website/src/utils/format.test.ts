import { describe, expect, it } from 'vite-plus/test'
import { formatAmount } from './format'

describe('formatAmount', () => {
  it('formats cents as a two-decimal yuan amount', () => {
    expect(formatAmount(2900, 'en', 'N/A')).toBe('¥29.00')
    expect(formatAmount(5, 'en', 'N/A')).toBe('¥0.05')
    expect(formatAmount(0, 'en', 'N/A')).toBe('¥0.00')
  })

  it('groups thousands', () => {
    expect(formatAmount(123456789, 'en', 'N/A')).toBe('¥1,234,567.89')
    expect(formatAmount(123456789, 'zh-CN', 'N/A')).toBe('¥1,234,567.89')
    expect(formatAmount(123456789, 'zh-TW', 'N/A')).toBe('¥1,234,567.89')
  })

  it('uses the fallback for non-finite amounts', () => {
    expect(formatAmount(Number.NaN, 'en', 'N/A')).toBe('N/A')
    expect(formatAmount(Number.POSITIVE_INFINITY, 'en', 'N/A')).toBe('N/A')
    expect(formatAmount(Number.NEGATIVE_INFINITY, 'en', 'N/A')).toBe('N/A')
  })

  it('uses the fallback when the amount is missing', () => {
    expect(formatAmount(undefined, 'en', 'N/A')).toBe('N/A')
    expect(formatAmount(null, 'en', 'N/A')).toBe('N/A')
  })
})
