// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { GroupInfo } from '~/api/device'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import GroupDetailPage from './[groupId].vue'

const apiMocks = vi.hoisted(() => ({
  getGroupOverview: vi.fn(),
  leaveDeviceGroup: vi.fn(),
  updateGroupAvatar: vi.fn(),
  updateGroupName: vi.fn(),
  updateMyGroupNickname: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const uploadMock = vi.hoisted(() => vi.fn())

vi.mock('~/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/api/client')>()),
  weilaUpload: uploadMock,
}))

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

// SAFETY: the group page treats settings as an opaque object in this fixture.
const GROUP: GroupInfo = {
  groupId: 3,
  num: '100003',
  name: '家庭群',
  avatar: '',
  isCreator: true,
  isAdmin: true,
  isAudit: false,
  intro: '',
  createdAt: '2026-01-01 00:00:00',
  memberCount: 5,
  settings: {} as GroupInfo['settings'],
  myNickname: '',
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  apiMocks.getGroupOverview.mockReset()
  apiMocks.leaveDeviceGroup.mockReset()
  apiMocks.updateGroupAvatar.mockReset()
  apiMocks.updateGroupName.mockReset()
  apiMocks.updateMyGroupNickname.mockReset()
  uploadMock.mockReset()
  showToast.mockReset()
})

async function mountGroup(group: GroupInfo = GROUP): Promise<MountedPage> {
  apiMocks.getGroupOverview.mockResolvedValue(group)
  mounted = await mountPage(GroupDetailPage, {
    path: '/devices/:id/groups/:groupId',
    url: '/devices/1/groups/3',
    name: '/devices/[id]/groups/[groupId]',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

describe('group detail press feedback', () => {
  it('gives the avatar picker the shared press shortcut', async () => {
    const page = await mountGroup()
    const avatar = page.host.querySelector<HTMLButtonElement>('button[aria-label="修改群头像"]')

    expect(avatar).not.toBeNull()
    expect(avatar?.classList.contains('press')).toBe(true)
    expect(avatar?.classList.contains('disabled:cursor-default')).toBe(true)
    expect(avatar?.classList.contains('transition-transform')).toBe(false)
    expect(avatar?.classList.contains('active:scale-[0.97]')).toBe(false)
  })

  it('keeps the panel rows tint-only with explicit 150ms ease-out color feedback', async () => {
    const page = await mountGroup()
    const rows = [...page.host.querySelectorAll<HTMLButtonElement>('section.panel button')]

    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.classList.contains('transition-colors')).toBe(true)
      expect(row.classList.contains('duration-150')).toBe(true)
      expect(row.classList.contains('ease-[var(--ease-out)]')).toBe(true)
      expect(row.classList.contains('active:bg-surface-field')).toBe(true)
      expect(row.classList.contains('motion-reduce:transition-none')).toBe(true)
      expect(row.classList.contains('active:scale-[0.97]')).toBe(false)
    }
  })
})
