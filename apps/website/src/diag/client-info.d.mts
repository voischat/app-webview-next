export type DiagClientInfo = {
  platform: 'ios-webview' | 'android-webview' | 'desktop' | 'unknown'
  engine?: 'webkit' | 'blink'
  engineVersion?: string
  osVersion?: string
}

export declare function parseClientInfo(userAgent: string): DiagClientInfo
