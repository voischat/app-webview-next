const FAMILIES = ['dialog', 'drawer', 'alert-dialog']

function slotOf(element: Element): string {
  return element.getAttribute('data-slot') ?? ''
}

function isContentOf(slot: string, family: string): boolean {
  return slot === `${family}-content` || slot === `${family}-viewport`
}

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
