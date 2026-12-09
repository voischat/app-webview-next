/** The debug-preview page an edited URL points at, or null when it is not one. */
export function previewUrlHref(value: string, base: URL): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return null

  let next: URL
  try {
    // A relative value resolves against the current page, so path, query and
    // hash edits keep the host and port the phone opened.
    next = new URL(trimmed, base)
  } catch {
    return null
  }
  // Only web pages can be previewed; `javascript:` and `mailto:` parse fine.
  if (next.protocol !== 'http:' && next.protocol !== 'https:') return null
  return next.href
}

/**
 * Reload the preview in place. The native shell keeps the page it loaded, so an
 * edited URL alone can leave the WebView showing the previous build.
 */
export function reloadPreview(): void {
  window.location.reload()
}
