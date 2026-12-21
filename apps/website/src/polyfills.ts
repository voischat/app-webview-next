interface HasOwnObject {
  hasOwnProperty: (key: PropertyKey) => boolean
}

interface ObjectApi {
  hasOwn?: (target: HasOwnObject, key: PropertyKey) => boolean
  defineProperty: typeof Object.defineProperty
}

// SAFETY: every supported engine has Object.defineProperty; only hasOwn is optional here.
const objectApi = Object as ObjectApi
if (objectApi.hasOwn === undefined) {
  objectApi.defineProperty(Object, 'hasOwn', {
    value: (target: HasOwnObject, key: PropertyKey) =>
      Object.prototype.hasOwnProperty.call(target, key),
    configurable: true,
    writable: true,
  })
}

function hasBootApi(name: string): boolean {
  return name in window
}

if (!hasBootApi('globalThis')) {
  Object.defineProperty(window, 'globalThis', {
    value: window,
    configurable: true,
    writable: true,
  })
}
if (!hasBootApi('queueMicrotask')) {
  window.queueMicrotask = (callback) => {
    void Promise.resolve().then(callback)
  }
}

if (!('getAnimations' in Element.prototype)) {
  objectApi.defineProperty(Element.prototype, 'getAnimations', {
    value: () => [],
    configurable: true,
    writable: true,
  })
}

if (!hasBootApi('WeakRef')) {
  class StrongRefShim<T extends object> {
    private readonly held: T
    constructor(held: T) {
      this.held = held
    }
    deref(): T | undefined {
      return this.held
    }
  }
  objectApi.defineProperty(window, 'WeakRef', {
    value: StrongRefShim,
    configurable: true,
    writable: true,
  })
}

interface AbortSignalLike extends EventTarget {
  aborted: boolean
  reason: Error | undefined
  throwIfAborted: () => void
}

class AbortSignalPolyfill extends EventTarget implements AbortSignalLike {
  aborted = false
  reason: Error | undefined

  throwIfAborted(): void {
    if (this.aborted) throw this.reason ?? new Error('Aborted')
  }
}

class AbortControllerPolyfill {
  readonly signal: AbortSignalLike = new AbortSignalPolyfill()

  abort(reason?: Error): void {
    if (this.signal.aborted) return
    this.signal.aborted = true
    this.signal.reason = reason
    this.signal.dispatchEvent(new Event('abort'))
  }
}

if (!hasBootApi('AbortController')) {
  Object.defineProperty(window, 'AbortController', {
    value: AbortControllerPolyfill,
    configurable: true,
    writable: true,
  })
  Object.defineProperty(window, 'AbortSignal', {
    value: AbortSignalPolyfill,
    configurable: true,
    writable: true,
  })
}

if (hasBootApi('AbortController') && !('throwIfAborted' in AbortSignal.prototype)) {
  objectApi.defineProperty(AbortSignal.prototype, 'throwIfAborted', {
    value: function (this: AbortSignalLike) {
      if (this.aborted) throw this.reason ?? new Error('Aborted')
    },
    configurable: true,
    writable: true,
  })
}
