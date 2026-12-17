export function toChatDisplayUrl(value: string): string {
  if (value === '') return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    url.protocol = 'https:'
    url.hash = ''
    return url.href
  } catch {
    return ''
  }
}
