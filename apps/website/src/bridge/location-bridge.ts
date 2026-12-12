export type {
  BridgeLocation,
  BridgePermissionName,
  GetLocationRes,
  GetPermissionsRes,
  StartLocationRes,
} from '@vois/webview-bridge'

export const LOCATION_MIN_INTERVAL_MS = 5_000
export const LOCATION_MAX_TIME_MS = 60_000

export const LOCATION_ERR_INVALID = -1
export const LOCATION_ERR_PERMISSION_DENIED = 1001

export const LOCATION_PERMISSION = 'location'
