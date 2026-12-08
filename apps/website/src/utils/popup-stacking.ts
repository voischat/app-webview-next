/**
 * Chrome below 114 lacks the popover top layer, and the UI SDK then paints a
 * popup's backdrop and content in DOM order at one shared z-index. When a popup
 * opens by toggling rather than at mount, the SDK appends the backdrop after the
 * content, so the gray layer covers the sheet and every tap lands on the backdrop
 * and dismisses the popup before it can be used. Restore the invariant the SDK
 * assumes: a backdrop sits before the content it dims. Later pairs stay later in
 * the body, so nested popups keep opening on top of earlier ones.
 */
const FAMILIES = ['dialog', 'drawer', 'alert-dialog']

function slotOf(element: Element): string {
  return element.getAttribute('data-slot') ?? ''
}

function isContentOf(slot: string, family: string): boolean {
  return slot === `${family}-content` || slot === `${family}-viewport`
}

/**
 * Puts the i-th backdrop of each family directly before the i-th content. The
 * SDK mounts a popup's content and backdrop as one pair and appends pairs in
 * opening order, so the lists share an index whatever order the parts landed in.
 */
export function orderBackdrops(root: Element): void {
  const children = Array.from(root.children)
  for (const family of FAMILIES) {
    const backdrops = children.filter((element) => slotOf(element) === `${family}-backdrop`)
    const contents = children.filter((element) => isContentOf(slotOf(element), family))
    for (const [index, backdrop] of backdrops.entries()) {
      const content = contents[index]
      if (content && backdrop.nextElementSibling !== content) root.insertBefore(backdrop, content)
    }
  }
}

/**
 * Watches the popup portal (the body) on engines without the popover top layer
 * and keeps backdrop order fixed. Returns a teardown for tests. On modern engines
 * the top layer owns the order, so nothing is observed.
 */
export function installPopupStacking(doc: Document = document): () => void {
  if ('showPopover' in HTMLElement.prototype) return () => {}
  const body = doc.body
  let scheduled = false
  const sync = (): void => {
    scheduled = false
    orderBackdrops(body)
  }
  const schedule = (): void => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(sync)
  }
  const observer = new MutationObserver(schedule)
  observer.observe(body, { childList: true })
  sync()
  return () => observer.disconnect()
}
