function createAnimationStub() {
  return {
    cancel() {},
    pause() {},
    commitStyles() {},
    currentTime: 0,
    startTime: 0,
    onfinish: null,
  }
}

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function isScrollToOptions(value: ScrollToOptions | number | undefined): value is ScrollToOptions {
  return value !== undefined && !Number.isFinite(value) && !Number.isNaN(value)
}

function scrollElementTo(this: Element, optionsOrX?: ScrollToOptions | number, y?: number): void {
  if (Number.isFinite(optionsOrX)) {
    this.scrollLeft = Number(optionsOrX)
    this.scrollTop = y ?? 0
    return
  }
  if (!isScrollToOptions(optionsOrX)) return
  if (optionsOrX.top !== undefined) this.scrollTop = optionsOrX.top
  if (optionsOrX.left !== undefined) this.scrollLeft = optionsOrX.left
}

let installed = false

export function installJsdomStubs(): void {
  if (installed) return
  installed = true

  if (!('getAnimations' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'getAnimations', {
      configurable: true,
      value: () => [],
    })
  }

  if (!('animate' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: () => createAnimationStub(),
    })
  }

  Element.prototype.scrollIntoView = () => {}
  Element.prototype.checkVisibility = () => true

  if (!('scrollTo' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollElementTo,
    })
  }

  window.ResizeObserver = ResizeObserverStub

  if (!document.querySelector('style[data-ui-sdk-testing]')) {
    const testingStyles = document.createElement('style')
    testingStyles.setAttribute('data-ui-sdk-testing', '')
    testingStyles.textContent = '[popover][data-open]{display:block!important}'
    document.head.append(testingStyles)
  }
}
