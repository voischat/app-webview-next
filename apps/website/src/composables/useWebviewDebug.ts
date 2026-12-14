const DEBUG_CLIENT_SELECTOR = 'script[src="/__debug/client.js"]'
const FEATURE_SIMULATION_KEY = 'vois-feature-simulation'

export function isWebviewDebug(): boolean {
  return document.querySelector(DEBUG_CLIENT_SELECTOR) !== null
}

export function isFeatureSimulationEnabled(): boolean {
  try {
    return localStorage.getItem(FEATURE_SIMULATION_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setFeatureSimulation(enabled: boolean): boolean {
  try {
    localStorage.setItem(FEATURE_SIMULATION_KEY, enabled ? 'on' : 'off')
    return true
  } catch {
    return false
  }
}
