// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WL_IDbFileData, WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { createWeilaUi } from '@vois/weila-sdk-ui/i18n'
import { createApp, h } from 'vue'
import ChatMediaBubble from './ChatMediaBubble.vue'

vi.mock('@vois/weila-sdk-core', async () => {
  const { createWeilaSdkCoreMock } = await import('~/test/weila-sdk-core-mock')
  return createWeilaSdkCoreMock()
})

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mediaMessage(msgType: number, fileInfo: WL_IDbFileData): WL_IDbMsgData {
  return {
    combo_id: 'm1',
    senderId: 7,
    sessionId: '9001',
    sessionType: 1,
    msgId: 1,
    created: 1700000000000,
    autoReply: 0,
    status: 1,
    msgType,
    fileInfo,
  }
}

function mountMediaBubble(message: WL_IDbMsgData, self = false): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(ChatMediaBubble, { message, self }) })
  app.use(createWeilaUi({ locale: 'en' }))
  app.mount(host)
  active = { app, host }
  return host
}

describe('ChatMediaBubble', () => {
  it('renders an image message with an https source inside a reserved box', () => {
    const host = mountMediaBubble(
      mediaMessage(WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE, {
        fileSize: 10,
        fileName: 'photo.jpg',
        fileUrl: 'http://uploads.test/photo.jpg',
      }),
    )

    const image = host.querySelector('img')
    expect(image).not.toBeNull()
    expect(image?.getAttribute('src')).toBe('https://uploads.test/photo.jpg')
    expect(image?.getAttribute('alt')).toBe('')

    const box = image?.parentElement
    expect(box?.className).toContain('h-50')
    expect(box?.className).toContain('w-40')
    expect(box?.className).toContain('rounded-2xl')
    expect(box?.className).toContain('overflow-hidden')
  })

  it('renders a video message with inline player attributes and an https source', () => {
    const host = mountMediaBubble(
      mediaMessage(WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE, {
        fileSize: 20,
        fileName: 'clip.mp4',
        fileUrl: 'http://uploads.test/clip.mp4',
      }),
    )

    const video = host.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.getAttribute('src')).toBe('https://uploads.test/clip.mp4')
    expect(video?.hasAttribute('controls')).toBe(true)
    expect(video?.getAttribute('preload')).toBe('metadata')
    expect(video?.hasAttribute('playsinline')).toBe(true)
  })

  it('renders a file message as a link to the https url', () => {
    const host = mountMediaBubble(
      mediaMessage(WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE, {
        fileSize: 30,
        fileName: 'report.pdf',
        fileUrl: 'http://uploads.test/report.pdf',
      }),
    )

    const link = host.querySelector('a')
    expect(link?.getAttribute('href')).toBe('https://uploads.test/report.pdf')
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link?.textContent?.trim()).toBe('report.pdf')
  })

  it('falls back to the file label when the file name is missing', () => {
    const host = mountMediaBubble(
      mediaMessage(WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE, {
        fileSize: 30,
        fileUrl: 'https://uploads.test/report.pdf',
      }),
    )

    expect(host.querySelector('a')?.textContent?.trim()).toBe('File')
  })

  it('keeps the reserved box with a preview label when the image url is unusable', () => {
    const host = mountMediaBubble(
      mediaMessage(WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE, {
        fileSize: 10,
        fileUrl: 'ftp://uploads.test/photo.jpg',
      }),
    )

    expect(host.querySelector('img')).toBeNull()
    const box = host.querySelector('.rounded-2xl')
    expect(box).not.toBeNull()
    expect(box?.className).toContain('h-50')
    expect(box?.textContent?.trim()).toBe('[Image]')
  })
})
