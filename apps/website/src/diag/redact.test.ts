import { describe, expect, it } from 'vite-plus/test'
import { redactValue, scrubText } from './redact.mjs'

describe('scrubText', () => {
  it('scrubs a credential from a URL query', () => {
    expect(scrubText('GET /v2/devices?token=abc123&page=2 failed')).toBe(
      'GET /v2/devices?token=[redacted]&page=2 failed',
    )
  })

  it('scrubs every credential key in a query', () => {
    expect(scrubText('https://api/x?access-token=a&sign=b&appid=c&password=d')).toBe(
      'https://api/x?access-token=[redacted]&sign=[redacted]&appid=[redacted]&password=[redacted]',
    )
  })

  it('scrubs a bare assignment in prose', () => {
    expect(scrubText('login failed with token=secret-abc and retry')).toBe(
      'login failed with token=[redacted] and retry',
    )
  })

  it('keeps non-credential params', () => {
    expect(scrubText('?page=2&size=10')).toBe('?page=2&size=10')
  })

  it('is idempotent on already-redacted text', () => {
    const once = scrubText('auth https://api/v2/x?token=abc123&sign=zz9 failed')
    expect(scrubText(once)).toBe(once)
  })
})

describe('redactValue', () => {
  it('redacts credential keys and keeps the rest', () => {
    expect(
      redactValue({
        token: 'a',
        sign: 'b',
        appid: 'c',
        password: 'd',
        authorization: 'e',
        'access-token': 'f',
        keep: 'g',
      }),
    ).toEqual({
      token: '[redacted]',
      sign: '[redacted]',
      appid: '[redacted]',
      password: '[redacted]',
      authorization: '[redacted]',
      'access-token': '[redacted]',
      keep: 'g',
    })
  })

  it('redacts nested values and leaves other shapes alone', () => {
    expect(
      redactValue({
        req: { token: 'a', page: 2 },
        list: [{ password: 'x' }, 3],
        label: 'token=abc',
      }),
    ).toEqual({
      req: { token: '[redacted]', page: 2 },
      list: [{ password: '[redacted]' }, 3],
      label: 'token=abc',
    })
  })
})
