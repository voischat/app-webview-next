// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { WeilaApiError } from '~/api/client'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import AddMembersPage from './add.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceFriends: vi.fn(),
  getGroupMembers: vi.fn(),
  addGroupMembers: vi.fn(),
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
  apiMocks.getDeviceFriends.mockReset()
  apiMocks.getGroupMembers.mockReset()
  apiMocks.addGroupMembers.mockReset()
  showToast.mockReset()
})

const friend = {
  userId: 2,
  userNum: '100002',
  nick: '张三',
  avatar: '',
  online: false,
}

function makeFriend(index: number) {
  return {
    userId: 1000 + index,
    userNum: `1000${String(index).padStart(3, '0')}`,
    nick: `好友${index}`,
    avatar: '',
    online: false,
  }
}

function makeExistingMember(userId: number) {
  return {
    userId,
    userNum: `2000${userId}`,
    nick: '已在群中',
    avatar: '',
    isAdmin: false,
    nickname: '',
  }
}

async function mountAddMembers(
  friends: ReturnType<typeof makeFriend>[] = [friend],
  members: ReturnType<typeof makeExistingMember>[] = [],
) {
  apiMocks.getDeviceFriends.mockResolvedValue(friends)
  apiMocks.getGroupMembers.mockResolvedValue(members)
  mounted = await mountPage(AddMembersPage, {
    path: '/devices/:id/groups/:groupId/members/add',
    url: '/devices/1/groups/3/members/add',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function candidateRows(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('.panel > button')]
}

function buttonWithText(host: HTMLElement, text: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(text),
  )
  if (!button) throw new Error(`${text} button is missing`)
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

describe('add members form errors', () => {
  it('keeps the confirm modal open with the network fallback when adding a member fails', async () => {
    const page = await mountAddMembers()
    apiMocks.addGroupMembers.mockRejectedValue(new Error('网络开小差了'))

    buttonWithText(page.host, '张三').click()
    await flush()
    buttonWithText(page.host, '添加成员').click()
    await flush()

    expect(dialogContent().textContent).toContain('确定将所选成员添加到群聊吗？')

    modalButton('确认').click()
    await flush()
    await flush()

    const alert = [...dialogContent().querySelectorAll('[role="alert"]')].find((item) =>
      item.textContent?.includes('无法连接服务器，请检查网络后重试。'),
    )
    expect(alert?.textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).toContain('确定将所选成员添加到群聊吗？')
    expect(showToast).not.toHaveBeenCalled()
    expect(apiMocks.addGroupMembers).toHaveBeenCalledWith(1, 3, [2])
  })

  it('shows the server message when the API rejects with a user-facing error', async () => {
    const page = await mountAddMembers()
    apiMocks.addGroupMembers.mockRejectedValue(new WeilaApiError(1, '群组已满', '群组已满'))

    buttonWithText(page.host, '张三').click()
    await flush()
    buttonWithText(page.host, '添加成员').click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    const alert = [...dialogContent().querySelectorAll('[role="alert"]')].find((item) =>
      item.textContent?.includes('群组已满'),
    )
    expect(alert?.textContent).toContain('群组已满')
    expect(dialogContent().querySelector('[role="alert"]')?.textContent).not.toContain(
      '无法连接服务器',
    )
  })
})

describe('add members long candidate list', () => {
  it('renders 50 candidates first and extends the window near the page bottom', async () => {
    const friends = Array.from({ length: 120 }, (_, index) => makeFriend(index))
    const page = await mountAddMembers(friends)

    expect(candidateRows(page.host)).toHaveLength(50)
    expect(candidateRows(page.host)[49]?.textContent).toContain('好友49')

    window.dispatchEvent(new Event('scroll'))
    await flush()
    expect(candidateRows(page.host)).toHaveLength(100)
    expect(candidateRows(page.host)[99]?.textContent).toContain('好友99')

    window.dispatchEvent(new Event('scroll'))
    await flush()
    expect(candidateRows(page.host)).toHaveLength(120)
  })

  it('selects every selectable candidate across the full unwindowed list', async () => {
    const friends = Array.from({ length: 60 }, (_, index) => makeFriend(index))
    const page = await mountAddMembers(friends, [makeExistingMember(1000)])
    apiMocks.addGroupMembers.mockResolvedValue(undefined)

    expect(candidateRows(page.host)).toHaveLength(50)

    buttonWithText(page.host, '全选').click()
    await flush()
    buttonWithText(page.host, '添加成员').click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.addGroupMembers).toHaveBeenCalledTimes(1)
    const memberIds = apiMocks.addGroupMembers.mock.calls[0]?.[2] ?? []
    expect(memberIds).toHaveLength(59)
    expect(memberIds).not.toContain(1000)
    expect(memberIds).toContain(1059)
  })

  it('renders a fallback name for a candidate with a blank nick', async () => {
    const page = await mountAddMembers([{ ...makeFriend(0), nick: '   ' }])

    const title = candidateRows(page.host)[0]?.querySelectorAll('.truncate')[0]
    expect(title?.textContent?.trim()).toBe('1000000')
  })
})
