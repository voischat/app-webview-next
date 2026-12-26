// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { Group } from '~/api/device'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import SearchGroupsPage from './search.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceGroups: vi.fn(),
  searchGroups: vi.fn(),
  joinDeviceGroup: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  showToast.mockReset()
})

function group(groupId: number, name: string): Group {
  return {
    groupId,
    num: String(groupId),
    name,
    avatar: '',
    isCreator: false,
    isAdmin: false,
    isAudit: false,
  }
}

async function mountSearchGroups(): Promise<MountedPage> {
  apiMocks.getDeviceGroups.mockResolvedValue([])
  mounted = await mountPage(SearchGroupsPage, {
    path: '/devices/:id/groups/search',
    url: '/devices/1/groups/search',
  })
  await flush()
  return mounted
}

async function searchFor(page: MountedPage, keyword: string): Promise<void> {
  const input = page.host.querySelector<HTMLInputElement>('input[type="search"]')
  if (!input) throw new Error('search input is missing')
  input.value = keyword
  input.dispatchEvent(new Event('input'))
  await flush()
  input.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await flush()
  await flush()
}

function resultRows(page: MountedPage): string[] {
  return Array.from(page.host.querySelectorAll<HTMLElement>('main ul li')).map(
    (row) => row.textContent ?? '',
  )
}

describe('group search actions', () => {
  it('keeps the previous rows visible while a new keyword is searching', async () => {
    let resolveNext: (groups: Group[]) => void = () => {}
    const pendingSearch = new Promise<Group[]>((resolve) => {
      resolveNext = resolve
    })
    apiMocks.searchGroups
      .mockResolvedValueOnce([group(7, 'Alpha')])
      .mockImplementationOnce(() => pendingSearch)

    const page = await mountSearchGroups()
    await searchFor(page, '7')
    expect(resultRows(page)).toHaveLength(1)
    expect(resultRows(page)[0]).toContain('Alpha')

    await searchFor(page, '8')
    expect(apiMocks.searchGroups).toHaveBeenCalledTimes(2)
    expect(resultRows(page)).toHaveLength(1)
    expect(resultRows(page)[0]).toContain('Alpha')
    expect(page.host.querySelector('main')?.textContent).not.toContain('Loading…')

    resolveNext([group(9, 'Beta')])
    await flush()
    await flush()
    expect(resultRows(page)).toHaveLength(1)
    expect(resultRows(page)[0]).toContain('Beta')
  })
})
