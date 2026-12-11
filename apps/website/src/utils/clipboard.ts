export interface ClipboardAccess {
  writeText: (text: string) => Promise<void>
  copyViaSelection: (text: string) => boolean
}

export async function copyText(text: string, clipboard: ClipboardAccess): Promise<boolean> {
  try {
    await clipboard.writeText(text)
    return true
  } catch {
    return clipboard.copyViaSelection(text)
  }
}

export function webviewClipboard(
  writeNative: (text: string) => Promise<boolean>,
  browser: ClipboardAccess = browserClipboard(),
): ClipboardAccess {
  return {
    writeText: async (text) => {
      if (await writeNative(text)) return
      await browser.writeText(text)
    },
    copyViaSelection: browser.copyViaSelection,
  }
}

function browserClipboard(): ClipboardAccess {
  return {
    writeText: async (text) => navigator.clipboard.writeText(text),
    copyViaSelection,
  }
}

function copyViaSelection(text: string): boolean {
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.position = 'fixed'
  field.style.top = '0'
  field.style.opacity = '0'
  document.body.append(field)
  try {
    field.focus()
    field.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
  }
}
