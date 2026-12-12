const IOS_DEVICE_PATTERN = /iPhone|iPad/
const IOS_OS_PATTERN = /(?:iPhone|iPad).*OS (\d+_\d+)/
const IOS_WEBKIT_PATTERN = /Safari\/(\d+(?:\.\d+)*)/
const ANDROID_PATTERN = /Android \d+.*Chrome\/(\d+)/
const ANDROID_OS_PATTERN = /Android (\d+(?:\.\d+)*)/
const DESKTOP_CHROME_PATTERN = /Chrome\/(\d+)/

export function parseClientInfo(userAgent) {
  const ua = String(userAgent ?? '')
  if (IOS_DEVICE_PATTERN.test(ua)) {
    const os = IOS_OS_PATTERN.exec(ua)
    const webkit = IOS_WEBKIT_PATTERN.exec(ua)
    return {
      platform: 'ios-webview',
      engine: 'webkit',
      engineVersion: webkit ? webkit[1] : 'unknown',
      osVersion: os ? os[1].replace('_', '.') : 'unknown',
    }
  }
  const android = ANDROID_PATTERN.exec(ua)
  if (android) {
    const os = ANDROID_OS_PATTERN.exec(ua)
    return {
      platform: 'android-webview',
      engine: 'blink',
      engineVersion: android[1],
      osVersion: os ? os[1] : 'unknown',
    }
  }
  const desktop = DESKTOP_CHROME_PATTERN.exec(ua)
  if (desktop && !ua.includes('Mobile')) {
    return { platform: 'desktop', engine: 'blink', engineVersion: desktop[1], osVersion: 'unknown' }
  }
  return { platform: 'unknown' }
}
