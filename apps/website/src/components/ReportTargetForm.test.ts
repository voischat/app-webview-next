// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { h } from 'vue'
import ReportTargetForm from './ReportTargetForm.vue'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { installJsdomStubs } from '~/test/jsdom'

const weilaFetch = vi.hoisted(() => vi.fn())

vi.mock('~/api/client', () => ({
  weilaFetch,
}))

vi.mock('~/composables/useWebviewBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/composables/useWebviewBridge')>()),
  useWebviewBridge: () => null,
}))

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  weilaFetch.mockReset()
})

async function mountReportForm(url: string): Promise<MountedPage> {
  mounted = await mountPage(
    { render: () => h(ReportTargetForm, { target: 'user' }) },
    { path: '/report/:target', url, locale: 'zh-CN' },
  )
  await flush()
  return mounted
}

function submitForm(page: MountedPage): void {
  const form = page.host.querySelector('form')
  if (!form) throw new Error('form is missing')
  form.dispatchEvent(new Event('submit', { cancelable: true }))
}

describe('ReportTargetForm submit errors', () => {
  it('renders the invalid-id alert inline and opens no ResultModal', async () => {
    installJsdomStubs()
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView')
    const page = await mountReportForm('/report/user')

    submitForm(page)
    await flush()

    const alert = page.host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('举报对象无效。')
    const fieldset = page.host.querySelector('fieldset')
    expect(fieldset).not.toBeNull()
    expect(
      alert!.compareDocumentPosition(fieldset!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(weilaFetch).not.toHaveBeenCalled()
    scrollSpy.mockRestore()
  })

  it('keeps the success ResultModal on a successful submit', async () => {
    weilaFetch.mockResolvedValue({ errmsg: '' })
    const page = await mountReportForm('/report/user?id=42')

    submitForm(page)
    await flush()

    expect(weilaFetch).toHaveBeenCalledWith(
      '/v2/feedback/report-user',
      expect.objectContaining({ body: { id: 42, type: expect.any(String), content: '' } }),
    )
    expect(page.host.querySelector('[role="alert"]')).toBeNull()
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull()
  })
})
