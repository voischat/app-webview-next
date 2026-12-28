// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { h } from 'vue'
import { WeilaApiError } from '~/api/client'
import CategoryReportForm from './CategoryReportForm.vue'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { installJsdomStubs } from '~/test/jsdom'

const weilaFetch = vi.hoisted(() => vi.fn())

vi.mock('~/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/api/client')>()),
  weilaFetch,
}))

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  weilaFetch.mockReset()
})

async function mountFeedback(): Promise<MountedPage> {
  mounted = await mountPage(
    {
      render: () =>
        h(CategoryReportForm, {
          endpoint: '/v2/feedback/submit-feedback',
          i18nNamespace: 'feedback',
          listKey: 'categories',
          sectionLabelKey: 'category',
          textareaLabelKey: 'yourFeedback',
          placeholderKey: 'placeholder',
          submitKey: 'submit',
          successFallbackKey: 'successTitle',
        }),
    },
    { path: '/feedback', url: '/feedback', locale: 'en' },
  )
  await flush()
  return mounted
}

function first<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector)
  if (!element) throw new Error(`missing ${selector}`)
  return element
}

function submitForm(page: MountedPage): void {
  const form = page.host.querySelector('form')
  if (!form) throw new Error('form is missing')
  form.dispatchEvent(new Event('submit', { cancelable: true }))
}

async function fillContent(page: MountedPage, value: string): Promise<void> {
  const textarea = first<HTMLTextAreaElement>(page.host, 'textarea')
  textarea.value = value
  textarea.dispatchEvent(new Event('input'))
  await flush()
}

function chipRows(page: MountedPage): HTMLButtonElement[][] {
  return [...page.host.querySelectorAll<HTMLDivElement>('form .space-y-3 > div')].map((row) => [
    ...row.querySelectorAll<HTMLButtonElement>('button'),
  ])
}

describe('CategoryReportForm', () => {
  it('spaces only non-last chips and lets chips grow and wrap', async () => {
    const page = await mountFeedback()

    const rows = chipRows(page)
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row).toHaveLength(2)
      expect(row[0]?.classList.contains('mr-3')).toBe(true)
      expect(row[1]?.classList.contains('mr-3')).toBe(false)
      expect(row[1]?.classList.contains('chip')).toBe(true)
      expect(row[1]?.classList.contains('min-w-0')).toBe(true)
      expect(row[1]?.classList.contains('flex-1')).toBe(true)
      expect(row[1]?.classList.contains('h-auto')).toBe(true)
      expect(row[1]?.classList.contains('min-h-10')).toBe(true)
      expect(row[1]?.classList.contains('py-2')).toBe(true)
      expect(row[1]?.classList.contains('break-words')).toBe(true)
    }
  })

  it('submits the selected category and shows the success ResultModal', async () => {
    installJsdomStubs()
    weilaFetch.mockResolvedValue({ errmsg: 'Feedback received' })
    const page = await mountFeedback()

    first<HTMLButtonElement>(page.host, 'form .space-y-3 > div:nth-child(2) button').click()
    const textarea = first<HTMLTextAreaElement>(page.host, 'textarea')
    textarea.value = 'A problem'
    textarea.dispatchEvent(new Event('input'))
    await flush()

    submitForm(page)
    await flush()

    expect(weilaFetch).toHaveBeenCalledWith('/v2/feedback/submit-feedback', {
      body: { type: 'Device', content: 'A problem' },
    })
    expect(document.querySelector('[data-slot="dialog-content"]')?.textContent).toContain(
      'Feedback received',
    )
  })

  it('renders the description length error inside the second section', async () => {
    const page = await mountFeedback()

    const textarea = first<HTMLTextAreaElement>(page.host, 'textarea')
    textarea.value = 'x'.repeat(61)
    textarea.dispatchEvent(new Event('input'))
    await flush()

    submitForm(page)
    await flush()

    const section = page.host.querySelectorAll('section')[1]
    expect(section?.querySelector('[role="alert"]')?.textContent).toContain(
      'Descriptions can be at most 60 characters.',
    )
    expect(weilaFetch).not.toHaveBeenCalled()
  })

  it('blocks an empty submit and shows the required error under the textarea', async () => {
    const page = await mountFeedback()

    const textarea = first<HTMLTextAreaElement>(page.host, 'textarea')
    textarea.dispatchEvent(new Event('blur'))
    await flush()
    const section = page.host.querySelectorAll('section')[1]
    expect(section?.querySelector('[role="alert"]')?.textContent).toContain(
      'Please fill in this field.',
    )

    submitForm(page)
    await flush()

    expect(section?.querySelector('[role="alert"]')?.textContent).toContain(
      'Please fill in this field.',
    )
    expect(weilaFetch).not.toHaveBeenCalled()
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('blocks a whitespace-only submit the same way', async () => {
    const page = await mountFeedback()
    await fillContent(page, '   \n\t ')

    submitForm(page)
    await flush()

    const section = page.host.querySelectorAll('section')[1]
    expect(section?.querySelector('[role="alert"]')?.textContent).toContain(
      'Please fill in this field.',
    )
    expect(weilaFetch).not.toHaveBeenCalled()
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('maps a raw fetch failure to the localized network message in the footer', async () => {
    weilaFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const page = await mountFeedback()
    await fillContent(page, 'A problem')

    submitForm(page)
    await flush()

    expect(page.host.querySelector('footer [role="alert"]')?.textContent).toContain(
      'Could not reach the server. Check your connection and try again.',
    )
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('keeps the Weila API error message in the footer', async () => {
    weilaFetch.mockRejectedValue(new WeilaApiError(5, 'too many', 'Too many feedback submissions'))
    const page = await mountFeedback()
    await fillContent(page, 'A problem')

    submitForm(page)
    await flush()

    expect(page.host.querySelector('footer [role="alert"]')?.textContent).toContain(
      'Too many feedback submissions',
    )
  })
})
