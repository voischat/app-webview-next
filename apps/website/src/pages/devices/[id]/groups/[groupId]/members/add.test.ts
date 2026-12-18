// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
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

async function mountAddMembers() {
  apiMocks.getDeviceFriends.mockResolvedValue([friend])
  apiMocks.getGroupMembers.mockResolvedValue([])
  mounted = await mountPage(AddMembersPage, {
    path: '/devices/:id/groups/:groupId/members/add',
    url: '/devices/1/groups/3/members/add',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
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
  it('keeps the confirm modal open with the failure inside when adding a member fails', async () => {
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
      item.textContent?.includes('网络开小差了'),
    )
    expect(alert?.textContent).toContain('网络开小差了')
    expect(dialogContent().textContent).toContain('确定将所选成员添加到群聊吗？')
    expect(showToast).not.toHaveBeenCalled()
    expect(apiMocks.addGroupMembers).toHaveBeenCalledWith(1, 3, [2])
  })
})
