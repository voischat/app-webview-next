import { describe, expect, it } from 'vite-plus/test'
import { parseClientInfo } from './client-info.mjs'

const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1'
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 13; M2102K1AC) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/108.0.5359.128 Mobile Safari/537.36'
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('parseClientInfo', () => {
  it('parses an iOS WKWebView user agent', () => {
    expect(parseClientInfo(IOS_UA)).toEqual({
      platform: 'ios-webview',
      engine: 'webkit',
      engineVersion: '604.1',
      osVersion: '16.6',
    })
  })

  it('parses an Android WebView user agent', () => {
    expect(parseClientInfo(ANDROID_UA)).toEqual({
      platform: 'android-webview',
      engine: 'blink',
      engineVersion: '108',
      osVersion: '13',
    })
  })

  it('parses a desktop Chrome user agent', () => {
    expect(parseClientInfo(DESKTOP_UA)).toEqual({
      platform: 'desktop',
      engine: 'blink',
      engineVersion: '131',
      osVersion: 'unknown',
    })
  })

  it('reports unknown for a garbage string', () => {
    expect(parseClientInfo('not a user agent')).toEqual({ platform: 'unknown' })
  })
})
