const FACE_URLS = import.meta.glob<string>('../assets/emoji/face_*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

const EMOJI_KEYWORDS = [
  '微笑',
  '呲牙',
  '傲慢',
  '酷',
  '白眼',
  '不高兴',
  '笑哭',
  '闭嘴',
  '持刀',
  '大汗',
  '发怒',
  '感冒',
  '鬼脸',
  '害羞',
  '汗',
  '花痴',
  '滑稽',
  '坏笑',
  '机智',
  '惊吓',
  '可怜',
  '抠鼻',
  '哭',
  '左哼哼',
  '右哼哼',
  '苦笑',
  '困',
  '懒',
  '流鼻血',
  '亲亲',
  '糗',
  '热泪',
  '认真',
  '伤心',
  '衰',
  '委屈',
  '疑问',
  '邪恶',
  '斜眼',
  '中指',
  '加好友',
  '再见',
  '皱眉',
  '吐舌',
  '赞',
  '弱',
  'OK',
  '晕',
  '吐',
  '紫薇别走',
  '大刀',
  '鬼魂',
  '骷髅',
  '魔鬼',
  '玫瑰',
  '枯萎',
  '心',
  '心碎',
  '药丸',
  '咖啡',
  '棒球',
  '橙汁',
  '篮球',
  '礼物',
  '啤酒',
  '气球',
  '眼镜',
  '桌球',
  '足球',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
] as const

export const CHAT_EMOJI: ReadonlyMap<string, string> = new Map(
  EMOJI_KEYWORDS.flatMap((keyword, index) => {
    const src = FACE_URLS[`../assets/emoji/face_${index + 1}.png`]
    return src ? [[`[${keyword}]`, src] as const] : []
  }),
)

export type ChatTextSegment =
  | { kind: 'text'; text: string }
  | { kind: 'emoji'; code: string; src: string }

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const EMOJI_PATTERN = new RegExp(
  [...CHAT_EMOJI.keys()]
    .sort((left, right) => right.length - left.length)
    .map(escapePattern)
    .join('|'),
  'g',
)

export function parseChatText(text: string): ChatTextSegment[] {
  const segments: ChatTextSegment[] = []
  let cursor = 0
  EMOJI_PATTERN.lastIndex = 0
  let match = EMOJI_PATTERN.exec(text)
  while (match !== null) {
    if (match.index > cursor) {
      segments.push({ kind: 'text', text: text.slice(cursor, match.index) })
    }
    const code = match[0]
    const src = CHAT_EMOJI.get(code)
    if (src) segments.push({ kind: 'emoji', code, src })
    else segments.push({ kind: 'text', text: code })
    cursor = match.index + code.length
    match = EMOJI_PATTERN.exec(text)
  }
  if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) })
  return segments
}
