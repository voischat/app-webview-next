import type { LocationQuery } from 'vue-router'
import { parseAccountId } from '~/composables/useAccountId'

const ENTRY_SUFFIX = new Map([
  ['/devices', ''],
  ['/devices/groups', '/groups'],
  ['/devices/fence', '/location'],
])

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
