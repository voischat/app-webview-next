// @vitest-environment jsdom
import { describe, expect, it } from 'vite-plus/test'
import { installPopupStacking, orderBackdrops } from './popup-stacking'

function part(slot: string): HTMLElement {
  const element = document.createElement('div')
  element.setAttribute('data-slot', slot)
  return element
}

function slotsIn(root: Element): string[] {
  return Array.from(root.children).map((element) => element.getAttribute('data-slot') ?? '')
}

function container(...children: HTMLElement[]): HTMLElement {
  const root = document.createElement('div')
  root.append(...children)
  return root
}

describe('popup stacking order', () => {
  it('moves a backdrop that was appended after its content', () => {
    const root = container(part('dialog-content'), part('dialog-backdrop'))

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual(['dialog-backdrop', 'dialog-content'])
  })

  it('leaves a correctly ordered pair alone', () => {
    const root = container(part('dialog-backdrop'), part('dialog-content'))

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual(['dialog-backdrop', 'dialog-content'])
  })

  it('leaves completed nested pairs in place', () => {
    const root = container(
      part('dialog-backdrop'),
      part('dialog-content'),
      part('dialog-backdrop'),
      part('dialog-content'),
    )

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual([
      'dialog-backdrop',
      'dialog-content',
      'dialog-backdrop',
      'dialog-content',
    ])
  })

  it('uses the drawer viewport as the content half', () => {
    const root = container(part('drawer-viewport'), part('drawer-backdrop'))

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual(['drawer-backdrop', 'drawer-viewport'])
  })

  it('keeps two reopened dialogs nested in opening order', () => {
    const root = container(
      part('dialog-content'),
      part('dialog-backdrop'),
      part('dialog-content'),
      part('dialog-backdrop'),
    )

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual([
      'dialog-backdrop',
      'dialog-content',
      'dialog-backdrop',
      'dialog-content',
    ])
  })

  it('is stable across repeated passes', () => {
    const root = container(
      part('dialog-content'),
      part('dialog-backdrop'),
      part('dialog-content'),
      part('dialog-backdrop'),
    )

    orderBackdrops(root)
    orderBackdrops(root)

    expect(slotsIn(root)).toEqual([
      'dialog-backdrop',
      'dialog-content',
      'dialog-backdrop',
      'dialog-content',
    ])
  })

  it('leaves a backdrop alone while its content is unmounted', () => {
    const root = container(part('dialog-backdrop'))

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual(['dialog-backdrop'])
  })

  it('never pairs a backdrop with a different family', () => {
    const root = container(
      part('dialog-backdrop'),
      part('drawer-viewport'),
      part('drawer-backdrop'),
    )

    orderBackdrops(root)

    expect(slotsIn(root)).toEqual(['dialog-backdrop', 'drawer-backdrop', 'drawer-viewport'])
  })

  it('reorders a backdrop appended after the observer starts', async () => {
    document.body.innerHTML = ''
    const stop = installPopupStacking(document)
    try {
      document.body.append(part('dialog-content'), part('dialog-backdrop'))
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(slotsIn(document.body)).toEqual(['dialog-backdrop', 'dialog-content'])
    } finally {
      stop()
    }
  })

  it('stays inert when the top layer exists', () => {
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      value: () => {},
      configurable: true,
    })
    document.body.innerHTML = ''
    try {
      const stop = installPopupStacking(document)
      document.body.append(part('dialog-content'), part('dialog-backdrop'))
      stop()

      expect(slotsIn(document.body)).toEqual(['dialog-content', 'dialog-backdrop'])
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
    }
  })
})
