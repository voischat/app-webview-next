import { describe, expect, it } from 'vite-plus/test'
import { toChatDisplayUrl } from './chat-urls'

describe('toChatDisplayUrl', () => {
  it('upgrades http oss links to https and keeps the query', () => {
    expect(
      toChatDisplayUrl(
        'http://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/g/33810/bc12_avt.jpg?v=1785139905',
      ),
    ).toBe('https://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/g/33810/bc12_avt.jpg?v=1785139905')
  })

  it('keeps https links unchanged and drops the hash', () => {
    expect(toChatDisplayUrl('https://cdn.voischat.cn/a.png#frag')).toBe(
      'https://cdn.voischat.cn/a.png',
    )
  })

  it('returns empty for empty, non-string, and non-http values', () => {
    expect(toChatDisplayUrl('')).toBe('')
    expect(toChatDisplayUrl('data:image/png;base64,AAAA')).toBe('')
    expect(toChatDisplayUrl('javascript:alert(1)')).toBe('')
    expect(toChatDisplayUrl('not a url')).toBe('')
  })
})
