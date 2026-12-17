import { describe, expect, it } from 'vite-plus/test'
import { getMessageThumbnailUrl } from './thumbnail'

describe('getMessageThumbnailUrl', () => {
  it('appends the image style as the first query parameter', () => {
    expect(getMessageThumbnailUrl('https://uploads.test/photo.jpg', 'image')).toBe(
      'https://uploads.test/photo.jpg?x-oss-process=style/hw320',
    )
  })

  it('appends the video snapshot process as the first query parameter', () => {
    expect(getMessageThumbnailUrl('https://uploads.test/clip.mp4', 'video')).toBe(
      'https://uploads.test/clip.mp4?x-oss-process=video/snapshot,t_0,f_jpg,m_fast,w_320,ar_auto',
    )
  })

  it('joins onto an existing query with an ampersand', () => {
    expect(getMessageThumbnailUrl('https://uploads.test/photo.jpg?v=1', 'image')).toBe(
      'https://uploads.test/photo.jpg?v=1&x-oss-process=style/hw320',
    )
    expect(getMessageThumbnailUrl('https://uploads.test/clip.mp4?v=1', 'video')).toBe(
      'https://uploads.test/clip.mp4?v=1&x-oss-process=video/snapshot,t_0,f_jpg,m_fast,w_320,ar_auto',
    )
  })

  it('returns empty for an empty or missing url', () => {
    expect(getMessageThumbnailUrl('', 'image')).toBe('')
    expect(getMessageThumbnailUrl(undefined, 'video')).toBe('')
  })
})
