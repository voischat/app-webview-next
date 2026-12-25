import { describe, expect, it } from 'vite-plus/test'
import { WeilaApiError } from '~/api/client'
import { userErrorMessage } from './user-error'

describe('userErrorMessage', () => {
  it('keeps the server message for a Weila API error', () => {
    expect(userErrorMessage(new WeilaApiError(5, 'err', '群组已满'), 'network')).toBe('群组已满')
  })

  it('uses the fallback for a plain error', () => {
    expect(userErrorMessage(new TypeError('Failed to fetch'), 'network')).toBe('network')
  })

  it('uses the fallback when no error is present', () => {
    expect(userErrorMessage(null, 'network')).toBe('network')
    expect(userErrorMessage(undefined, 'network')).toBe('network')
  })
})
