// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { h } from 'vue'
import JoinGroupModal from './JoinGroupModal.vue'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

let mounted: MountedPage | null = null
let confirms: string[] = []

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  confirms = []
  showToast.mockReset()
})

interface JoinModalOptions {
  needsAudit?: boolean
  error?: string
}

async function mountJoinModal(options: JoinModalOptions = {}) {
  confirms = []
  mounted = await mountPage(
    {
      render: () =>
        h(
          JoinGroupModal,
          {
            groupName: '测试群',
            needsAudit: options.needsAudit ?? true,
            loading: false,
            error: options.error,
            onConfirm: (detail: string) => confirms.push(detail),
          },
          {},
        ),
    },
    { path: '/', url: '/', locale: 'zh-CN' },
  )
  await flush()
  return mounted
}

function confirmButton(): HTMLButtonElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  const button = [...content.querySelectorAll<HTMLButtonElement>('footer button')].find(
    (item) => item.textContent?.trim() === '确认',
  )
  if (!button) throw new Error('confirm button is missing')
  return button
}

function fillReason(value: string): void {
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea')
  if (!textarea) throw new Error('reason textarea is missing')
  textarea.value = value
  textarea.dispatchEvent(new Event('input'))
}

describe('JoinGroupModal audit reason errors', () => {
  it('renders the required alert inline and never toasts on empty reason', async () => {
    await mountJoinModal()

    confirmButton().click()
    await flush()

    const alert = document.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('此项不能为空。')
    expect(showToast).not.toHaveBeenCalled()
    expect(confirms).toHaveLength(0)
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull()
  })

  it('clears the alert when the reason is edited again', async () => {
    await mountJoinModal()

    confirmButton().click()
    await flush()

    fillReason('希望加入')
    await flush()

    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it('shows the direct join error when the group needs no approval', async () => {
    await mountJoinModal({ needsAudit: false, error: '群组已满' })

    expect(document.querySelector('textarea')).toBeNull()
    const alert = document.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('群组已满')
  })
})
