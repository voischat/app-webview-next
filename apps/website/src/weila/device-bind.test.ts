import { describe, expect, it } from 'vite-plus/test'
import { bindTargetPath, isValidPairingCode, parseBindFailure } from './device-bind'

describe('isValidPairingCode', () => {
  it('accepts exactly six digits', () => {
    expect(isValidPairingCode('012345')).toBe(true)
    expect(isValidPairingCode('12345')).toBe(false)
    expect(isValidPairingCode('1234567')).toBe(false)
    expect(isValidPairingCode('12345a')).toBe(false)
    expect(isValidPairingCode('')).toBe(false)
  })
})

describe('parseBindFailure', () => {
  it('splits the SDK RET_CODE envelope into code and message', () => {
    expect(parseBindFailure('RET_CODE:30-MESSAGE:验证码错误:END')).toEqual({
      code: 30,
      message: '验证码错误',
    })
  })

  it('keeps colons inside the server message', () => {
    expect(parseBindFailure('RET_CODE:107-MESSAGE:失败:请重试:END')).toEqual({
      code: 107,
      message: '失败:请重试',
    })
  })

  it('keeps plain messages without a result code', () => {
    expect(parseBindFailure('消息超时')).toEqual({ code: null, message: '消息超时' })
    expect(parseBindFailure('')).toEqual({ code: null, message: '' })
  })
})

describe('bindTargetPath', () => {
  it('opens the device detail page for a slave device', () => {
    expect(bindTargetPath({ userId: 77, extensionType: 0 })).toBe('/devices/77')
  })

  it('opens the group manager for a sub device', () => {
    expect(bindTargetPath({ userId: 88, extensionType: 1 })).toBe('/devices/88/groups')
  })

  it('falls back to the device list without a valid user id', () => {
    expect(bindTargetPath({ userId: 0, extensionType: 0 })).toBe('/devices')
  })
})
