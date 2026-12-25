// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import ChatComposer from './ChatComposer.vue'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        chat: {
          pttHold: 'Hold to talk',
          pttRelease: 'Release to send',
          audioUnavailable: 'Voice is unavailable on this device.',
          send: 'Send',
          sendImage: 'Send image',
          sendFile: 'Send file',
        },
      },
    },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

interface ComposerHandlers {
  onPttStart?: () => void
  onPttStop?: () => void
  onPickFile?: (file: File, kind: 'file' | 'image' | 'video') => void
  onSubmit?: () => void
}

function mountComposer(
  draft: ReturnType<typeof ref<string>>,
  props: { audioReady?: boolean; pttStatus?: 'idle' | 'recording' | 'processing' } = {},
  handlers: ComposerHandlers = {},
): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ChatComposer, {
        modelValue: draft.value,
        'onUpdate:modelValue': (value: string) => (draft.value = value),
        onPttStart: handlers.onPttStart,
        onPttStop: handlers.onPttStop,
        onPickFile: handlers.onPickFile,
        onSubmit: handlers.onSubmit,
        ...props,
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return host
}

function sendButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="Send"]')
  if (!button) throw new Error('send button is missing')
  return button
}

function pttButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="Hold to talk"]')
  if (!button) throw new Error('ptt button is missing')
  return button
}

function composerInput(host: HTMLElement): HTMLInputElement {
  const input = host.querySelector<HTMLInputElement>('input[type="text"]')
  if (!input) throw new Error('composer input is missing')
  return input
}

function enterKey(options: { isComposing?: boolean; keyCode?: number } = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
    isComposing: options.isComposing ?? false,
  })
  if (options.keyCode !== undefined) {
    Object.defineProperty(event, 'keyCode', { value: options.keyCode })
  }
  return event
}

describe('ChatComposer', () => {
  it('emits submit with the draft and clears through the model', async () => {
    const draft = ref('hello')
    let submitted = 0
    const host = mountComposer(draft, {}, { onSubmit: () => (submitted += 1) })

    sendButton(host).click()
    await flush()

    expect(submitted).toBe(1)

    draft.value = ''
    await flush()
    expect(sendButton(host).disabled).toBe(true)

    sendButton(host).click()
    await flush()
    expect(submitted).toBe(1)
  })

  it('disables the ptt button with a reason while audio is unavailable', () => {
    const draft = ref('')
    const host = mountComposer(draft, { audioReady: false })

    expect(pttButton(host).disabled).toBe(true)
    expect(host.textContent).toContain('Voice is unavailable on this device.')
  })

  it('switches the ptt label while recording and emits hold and release', async () => {
    const draft = ref('')
    let started = 0
    let stopped = 0
    const host = mountComposer(
      draft,
      { pttStatus: 'recording', audioReady: true },
      { onPttStart: () => (started += 1), onPttStop: () => (stopped += 1) },
    )

    const recordingButton = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Release to send"]',
    )
    expect(recordingButton).not.toBeNull()

    recordingButton?.dispatchEvent(new Event('pointerdown'))
    recordingButton?.dispatchEvent(new Event('pointerup'))
    await flush()

    expect(started).toBe(1)
    expect(stopped).toBe(1)
  })

  it('emits picked files with their kind', async () => {
    const draft = ref('')
    const picked: Array<{ file: File; kind: string }> = []
    const host = mountComposer(
      draft,
      {},
      { onPickFile: (file, kind) => picked.push({ file, kind }) },
    )

    const imageInput = host.querySelector<HTMLInputElement>('input[accept="image/*"]')
    if (!imageInput) throw new Error('image input is missing')
    const file = new File(['image-bytes'], 'photo.jpg')
    Object.defineProperty(imageInput, 'files', { value: [file] })
    imageInput.dispatchEvent(new Event('change'))
    await flush()

    expect(picked).toEqual([{ file, kind: 'image' }])
    expect(imageInput.value).toBe('')
  })

  it('shows only the image and file entries in the icon row', () => {
    const draft = ref('')
    const host = mountComposer(draft)

    expect(host.querySelector('button[aria-label="Send image"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="Send file"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="Send video"]')).toBeNull()
    expect(host.querySelector('input[accept="video/*"]')).not.toBeNull()
  })

  it('submits on Enter and prevents the default action', async () => {
    const draft = ref('hello')
    let submitted = 0
    const host = mountComposer(draft, {}, { onSubmit: () => (submitted += 1) })
    const input = composerInput(host)

    const event = enterKey()
    input.dispatchEvent(event)
    await flush()

    expect(input.getAttribute('enterkeyhint')).toBe('send')
    expect(submitted).toBe(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('ignores Enter while an IME composition is active', async () => {
    const draft = ref('hello')
    let submitted = 0
    const host = mountComposer(draft, {}, { onSubmit: () => (submitted += 1) })
    const input = composerInput(host)

    const composing = enterKey({ isComposing: true })
    input.dispatchEvent(composing)
    const legacy = enterKey({ keyCode: 229 })
    input.dispatchEvent(legacy)
    await flush()

    expect(submitted).toBe(0)
    expect(composing.defaultPrevented).toBe(false)
    expect(legacy.defaultPrevented).toBe(false)
  })

  it('floats the audio notice above the footer instead of taking layout space', () => {
    const draft = ref('')
    const host = mountComposer(draft, { audioReady: false })

    const notice = host.querySelector('p')
    expect(notice?.textContent).toContain('Voice is unavailable on this device.')
    expect(notice?.className).toContain('pointer-events-none')
    expect(notice?.className).toContain('absolute')
    expect(notice?.className).toContain('bottom-full')
  })

  it('shows disabled and press styling on the send button', () => {
    const draft = ref('hello')
    const host = mountComposer(draft)

    const classes = sendButton(host).className
    expect(classes).toContain('disabled:opacity-50')
    expect(classes).toContain('disabled:pointer-events-none')
    expect(classes).toContain('press')
    expect(classes).not.toContain('active:scale-[0.97]')
  })

  it('gives the attachment icon buttons reduced-motion-safe press feedback', () => {
    const draft = ref('')
    const host = mountComposer(draft)

    for (const label of ['Send image', 'Send file']) {
      const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
      expect(button?.classList.contains('icon-button')).toBe(true)
      expect(button?.classList.contains('motion-reduce:active:scale-100')).toBe(true)
    }
  })

  it('keeps the hold-to-talk button in press feedback state without a pulse loop', () => {
    const draft = ref('')
    const host = mountComposer(draft, { pttStatus: 'recording', audioReady: true })

    const recordingButton = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Release to send"]',
    )
    if (!recordingButton) throw new Error('recording ptt button is missing')
    const classes = recordingButton.className
    expect(classes).toContain('touch-none')
    expect(classes).toContain('select-none')
    expect(classes).toContain('[-webkit-touch-callout:none]')
    expect(recordingButton.classList.contains('press-tint')).toBe(true)
    expect(classes).not.toContain('active:scale-[0.97]')
    expect(classes).toContain('bg-danger')
    expect(classes).not.toContain('animate-pulse')
  })

  it('uses the tint press shortcut on the idle hold-to-talk button', () => {
    const draft = ref('')
    const host = mountComposer(draft)

    const button = pttButton(host)
    expect(button.classList.contains('press-tint')).toBe(true)
    expect(button.className).toContain('bg-chat-accent')
  })

  it('prevents the context menu on the hold-to-talk button', () => {
    const draft = ref('')
    const host = mountComposer(draft)

    const event = new Event('contextmenu', { bubbles: true, cancelable: true })
    pttButton(host).dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })
})
