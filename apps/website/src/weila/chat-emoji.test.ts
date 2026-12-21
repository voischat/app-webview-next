import { describe, expect, it } from 'vite-plus/test'
import { CHAT_EMOJI, parseChatText } from './chat-emoji'

describe('CHAT_EMOJI', () => {
  it('covers the bracket codes named in the issue with their face assets', () => {
    const expected = {
      '[微笑]': 'face_1.png',
      '[感冒]': 'face_12.png',
      '[不高兴]': 'face_6.png',
      '[傲慢]': 'face_3.png',
      '[啤酒]': 'face_65.png',
      '[气球]': 'face_66.png',
      '[9]': 'face_79.png',
    }
    for (const [code, asset] of Object.entries(expected)) {
      expect(CHAT_EMOJI.get(code)).toContain(asset)
    }
  })

  it('registers every SDK bracket code against a distinct asset url', () => {
    expect(CHAT_EMOJI.size).toBe(79)
    expect(new Set(CHAT_EMOJI.values()).size).toBe(79)
    for (const code of CHAT_EMOJI.keys()) {
      expect(code).toMatch(/^\[.+\]$/)
    }
  })
})

describe('parseChatText', () => {
  it('splits known bracket codes into emoji segments', () => {
    const segments = parseChatText('[感冒][不高兴]')
    expect(segments).toHaveLength(2)
    expect(segments.map((segment) => (segment.kind === 'emoji' ? segment.code : ''))).toEqual([
      '[感冒]',
      '[不高兴]',
    ])
  })

  it('keeps surrounding text and unknown bracket codes intact', () => {
    expect(parseChatText('你好[啤酒][未收录]走起')).toEqual([
      { kind: 'text', text: '你好' },
      { kind: 'emoji', code: '[啤酒]', src: expect.stringContaining('face_65.png') },
      { kind: 'text', text: '[未收录]走起' },
    ])
  })

  it('leaves text without known codes as one text segment', () => {
    expect(parseChatText('plain [text]')).toEqual([{ kind: 'text', text: 'plain [text]' }])
    expect(parseChatText('')).toEqual([])
  })
})
