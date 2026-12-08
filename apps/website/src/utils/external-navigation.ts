/** Leaves the SPA for an external page; page tests mock this seam to inspect the URL. */
export function openExternalUrl(url: string): void {
  window.location.assign(url)
}
