/** The animation stub a reka-ui transition may cancel, pause, or commit. */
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

/**
 * Installs the DOM polyfills the UI SDK dialogs need under jsdom. Every stub is
 * presence-checked or an idempotent assignment, so mounting several pages in
 * one file stays safe.
 */
export function installJsdomStubs(): void {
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

  // The SDK's popover keeps its closed display even when forced open by a test.
  if (!document.querySelector('style[data-ui-sdk-testing]')) {
    const testingStyles = document.createElement('style')
    testingStyles.setAttribute('data-ui-sdk-testing', '')
    testingStyles.textContent = '[popover][data-open]{display:block!important}'
    document.head.append(testingStyles)
  }
}
