import type { LocationQuery } from 'vue-router'
import { parseAccountId } from '~/composables/useAccountId'

/** Original entry path -> device sub-page the entry opens. */
const ENTRY_SUFFIX = new Map([
  ['/devices', ''],
  ['/devices/groups', '/groups'],
  ['/devices/fence', '/location'],
])

/**
 * The native app addresses a device with `hardware-id` on the entry path, e.g.
 * `#/devices/?hardware-id=xxx` (device info), `#/devices/groups?hardware-id=xxx`
 * (device groups), or `#/devices/fence?hardware-id=xxx&markers=…` (an SOS
 * message's shared points). Hash routing resolves the bare entry to the device
 * list or to `/devices/:id` with `id="groups"`, so a usable id is rewritten to
 * the real route.
 *
 * The target carries every query key except `hardware-id`: the fence entry's
 * `markers`, `time`, and `coord` are the page's own payload and must survive
 * the rewrite. The device-info entry without an id already is the device list,
 * so it returns null. The groups and fence entries without a usable id redirect
 * to the device list instead: staying on the entry path would match
 * `/devices/:id` and open a device that does not exist. Any other path returns
 * null.
 */
export function deviceEntryTarget(
  path: string,
  query: LocationQuery,
): { path: string; query: LocationQuery } | null {
  const suffix = ENTRY_SUFFIX.get(path.replace(/\/+$/, ''))
  if (suffix === undefined) return null

  const raw = query['hardware-id']
  const id = parseAccountId(Array.isArray(raw) ? raw[0] : raw)
  if (id === null) return suffix === '' ? null : { path: '/devices', query: {} }

  const forwarded: LocationQuery = {}
  for (const [key, value] of Object.entries(query)) {
    if (key !== 'hardware-id') forwarded[key] = value
  }
  return { path: `/devices/${id}${suffix}`, query: forwarded }
}
