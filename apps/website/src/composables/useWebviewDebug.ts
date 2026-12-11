const DEBUG_CLIENT_SELECTOR = 'script[src="/__debug/client.js"]'

export function isWebviewDebug(): boolean {
  return document.querySelector(DEBUG_CLIENT_SELECTOR) !== null
}
