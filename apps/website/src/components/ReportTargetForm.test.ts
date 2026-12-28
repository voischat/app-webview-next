// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { h } from 'vue'
import { WeilaApiError } from '~/api/client'
import ReportTargetForm from './ReportTargetForm.vue'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { installJsdomStubs } from '~/test/jsdom'

const weilaFetch = vi.hoisted(() => vi.fn())

vi.mock('~/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/api/client')>()),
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

async function fillRemark(page: MountedPage, value: string): Promise<void> {
  const textarea = page.host.querySelector('textarea')
  if (!textarea) throw new Error('textarea is missing')
  textarea.value = value
  textarea.dispatchEvent(new Event('input'))
  await flush()
}

describe('ReportTargetForm submit errors', () => {
  it('renders the invalid-id alert in the fixed footer and keeps the form flow stable', async () => {
    installJsdomStubs()
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView')
    const page = await mountReportForm('/report/user')

    submitForm(page)
    await flush()

    const footer = page.host.querySelector('form > footer')
    const alert = footer?.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('举报对象无效。')
    const fieldset = page.host.querySelector('fieldset')
    expect(fieldset).not.toBeNull()
    expect(fieldset?.classList.contains('mt-3')).toBe(false)
    expect(page.host.querySelector('form > [role="alert"]')).toBeNull()
    expect(
      alert!.compareDocumentPosition(fieldset!) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy()
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(weilaFetch).not.toHaveBeenCalled()
    scrollSpy.mockRestore()
  })

  it('keeps the success ResultModal on a successful submit', async () => {
    weilaFetch.mockResolvedValue({ errmsg: '' })
    const page = await mountReportForm('/report/user?id=42')
    await fillRemark(page, 'Report content')

    submitForm(page)
    await flush()

    expect(weilaFetch).toHaveBeenCalledWith(
      '/v2/feedback/report-user',
      expect.objectContaining({
        body: { id: 42, type: expect.any(String), content: 'Report content' },
      }),
    )
    expect(page.host.querySelector('[role="alert"]')).toBeNull()
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull()
  })

  it('blocks an empty submit and shows the required error under the remark textarea', async () => {
    const page = await mountReportForm('/report/user?id=42')

    const textarea = page.host.querySelector('textarea')
    textarea?.dispatchEvent(new Event('blur'))
    await flush()
    expect(textarea?.nextElementSibling?.querySelector('[role="alert"]')?.textContent).toContain(
      '此项不能为空。',
    )

    submitForm(page)
    await flush()

    expect(textarea?.nextElementSibling?.querySelector('[role="alert"]')?.textContent).toContain(
      '此项不能为空。',
    )
    expect(page.host.querySelector('footer [role="alert"]')).toBeNull()
    expect(weilaFetch).not.toHaveBeenCalled()
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('blocks a whitespace-only submit the same way', async () => {
    const page = await mountReportForm('/report/user?id=42')
    await fillRemark(page, '   \n\t ')

    submitForm(page)
    await flush()

    const textarea = page.host.querySelector('textarea')
    expect(textarea?.nextElementSibling?.querySelector('[role="alert"]')?.textContent).toContain(
      '此项不能为空。',
    )
    expect(weilaFetch).not.toHaveBeenCalled()
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('renders the 18px input-field size on the remark textarea', async () => {
    const page = await mountReportForm('/report/user?id=42')

    const textarea = page.host.querySelector('textarea')
    expect(textarea?.classList.contains('input-field')).toBe(true)
    expect(textarea?.classList.contains('text-2nd-body')).toBe(false)
  })

  it('maps a raw fetch failure to the localized network message in the footer', async () => {
    weilaFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const page = await mountReportForm('/report/user?id=42')
    await fillRemark(page, 'Report content')

    submitForm(page)
    await flush()

    const alert = page.host.querySelector('footer [role="alert"]')
    expect(alert?.textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('keeps the Weila API error message in the footer', async () => {
    weilaFetch.mockRejectedValue(new WeilaApiError(5, 'too frequent', '举报太频繁'))
    const page = await mountReportForm('/report/user?id=42')
    await fillRemark(page, 'Report content')

    submitForm(page)
    await flush()

    expect(page.host.querySelector('footer [role="alert"]')?.textContent).toContain('举报太频繁')
  })
})
