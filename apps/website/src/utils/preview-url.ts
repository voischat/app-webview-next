export function previewUrlHref(value: string, base: URL): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return null

  let next: URL
  try {
    next = new URL(trimmed, base)
  } catch {
    return null
  }
  if (next.protocol !== 'http:' && next.protocol !== 'https:') return null
  return next.href
}

export function reloadPreview(): void {
  window.location.reload()
}
