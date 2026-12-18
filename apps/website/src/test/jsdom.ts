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

  window.ResizeObserver = ResizeObserverStub

  if (!document.querySelector('style[data-ui-sdk-testing]')) {
    const testingStyles = document.createElement('style')
    testingStyles.setAttribute('data-ui-sdk-testing', '')
    testingStyles.textContent = '[popover][data-open]{display:block!important}'
    document.head.append(testingStyles)
  }
}
