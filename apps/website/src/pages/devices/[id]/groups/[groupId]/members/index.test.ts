// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import MembersPage from './index.vue'

const apiMocks = vi.hoisted(() => ({
  getGroupMembers: vi.fn(),
  getDeviceGroups: vi.fn(),
  removeGroupMember: vi.fn(),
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
  apiMocks.getGroupMembers.mockReset()
  apiMocks.getDeviceGroups.mockReset()
  apiMocks.removeGroupMember.mockReset()
  showToast.mockReset()
})

const membersFixture = [
  { userId: 2, userNum: '100002', nick: '张三', avatar: '', isAdmin: false, nickname: '' },
  { userId: 3, userNum: '100003', nick: '李四', avatar: '', isAdmin: true, nickname: '' },
]

const creatorGroup = {
  groupId: 5,
  num: 'g-0005',
  name: '家庭群',
  avatar: '',
  isCreator: true,
  isAdmin: false,
  isAudit: false,
}

async function mountMembers(group = creatorGroup) {
  apiMocks.getGroupMembers.mockResolvedValue(membersFixture)
  apiMocks.getDeviceGroups.mockResolvedValue([group])
  mounted = await mountPage(MembersPage, {
    path: '/devices/:id/groups/:groupId/members',
    url: '/devices/1/groups/5/members',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function swipeButtons(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="移出群聊"]')]
}

function rowButton(host: HTMLElement, name: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(name),
  )
  if (!button) throw new Error(`${name} row is missing`)
  return button
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

function modalButton(label: string): HTMLButtonElement {
  const button = [...dialogContent().querySelectorAll<HTMLButtonElement>('footer button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

describe('group members swipe remove', () => {
  it('exposes remove only to managers and confirms with the member name', async () => {
    const page = await mountMembers()

    const buttons = swipeButtons(page.host)
    expect(buttons).toHaveLength(2)

    buttons[0]!.click()
    await flush()

    expect(dialogContent().textContent).toContain('移出群聊')
    expect(dialogContent().textContent).toContain('将李四移出群聊？')

    modalButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.removeGroupMember).toHaveBeenCalledWith(1, 5, 3)
    expect(showToast).toHaveBeenCalledWith('成员已移除。')
  })

  it('keeps the row tap navigation when the row is closed', async () => {
    const page = await mountMembers()

    rowButton(page.host, '李四').click()
    await flush()

    expect(page.router.currentRoute.value.path).toBe('/devices/1/groups/5/members/3')
  })

  it('hides the swipe remove from non-managers', async () => {
    const page = await mountMembers({ ...creatorGroup, isCreator: false, isAdmin: false })

    expect(swipeButtons(page.host)).toHaveLength(0)
  })

  it('shows the network fallback inside the modal when removal fails', async () => {
    const page = await mountMembers()
    apiMocks.removeGroupMember.mockRejectedValue(new TypeError('Failed to fetch'))

    swipeButtons(page.host)[0]!.click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(dialogContent().textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).not.toContain('Failed to fetch')
  })
})
