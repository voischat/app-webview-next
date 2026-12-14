/* oxlint-disable anti-slop/no-runtime-typeof -- This client validates untyped
   CustomEvent details and serializes arbitrary values at the browser boundary,
   where no schema library is available. */
;(function () {
  var bridgeEventName = 'vois-webview-debug'
  var eventsPath = '/__debug/events'
  var TRAIL_LIMIT = 30
  var ERROR_TRAIL_LIMIT = 20
  var SCROLL_THROTTLE_MS = 300
  var ERROR_REPEAT_MS = 30000
  var GESTURE_KINDS = [
    'pointerdown',
    'pointerup',
    'pointercancel',
    'touchstart',
    'touchend',
    'click',
  ]

  var clientId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
  window.__voisDebugClientId = clientId
  var CREDENTIAL_QUERY = /(access-?token|token|sign|appid|wxpay-appid|login-id)=([^&"'\s]+)/g
  var CREDENTIAL_KEYS = {
    'access-token': 1,
    token: 1,
    sign: 1,
    appid: 1,
    'wxpay-appid': 1,
    'login-id': 1,
    authorization: 1,
    password: 1,
  }
  function scrubString(text) {
    var head = text.charAt(0)
    if (head === '{' || head === '[') {
      try {
        return JSON.stringify(scrubCredentials(JSON.parse(text)))
      } catch {}
    }
    return text.replace(CREDENTIAL_QUERY, '$1=<redacted>')
  }
  function scrubCredentials(value) {
    if (typeof value === 'string') return scrubString(value)
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) value[i] = scrubCredentials(value[i])
      return value
    }
    if (value && typeof value === 'object') {
      for (var key in value) {
        value[key] = CREDENTIAL_KEYS[key.toLowerCase()]
          ? '<redacted>'
          : scrubCredentials(value[key])
      }
      return value
    }
    return value
  }
  var realFetch = window.fetch
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input && input.url
    if (
      url === eventsPath &&
      init &&
      typeof init.body === 'string' &&
      init.body.charAt(0) === '{'
    ) {
      var patched
      try {
        var parsed = JSON.parse(init.body)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsed.clientId = clientId
          patched = JSON.stringify(scrubCredentials(parsed))
        }
      } catch {}
      if (patched !== undefined) {
        init = Object.assign({}, init, { body: patched })
      }
    }
    return realFetch.call(this, input, init)
  }

  function hasBridgeCapture(query) {
    return new URLSearchParams(query).get('capture') === 'bridge'
  }

  function captureMode() {
    if (hasBridgeCapture(window.location.search)) return 'bridge'
    var hash = window.location.hash
    var queryAt = hash.indexOf('?')
    if (queryAt !== -1 && hasBridgeCapture(hash.slice(queryAt + 1))) return 'bridge'
    return 'full'
  }

  function runFullClient(source) {
    var executable = source.replace(/^export \{\};[ \t]*$/m, '')
    var script = document.createElement('script')
    script.textContent = '"use strict";' + executable
    document.head.appendChild(script)
    document.head.removeChild(script)
  }

  function serializeEvent(event) {
    var seen = new WeakSet()
    try {
      return JSON.stringify(event, function (_key, value) {
        if (typeof value === 'bigint') return value.toString()
        if (value instanceof Error) {
          return { name: value.name, message: value.message, stack: value.stack }
        }
        if (typeof value === 'object' && value !== null) {
          if (seen.has(value)) return '[Circular]'
          seen.add(value)
        }
        return value
      })
    } catch {
      return undefined
    }
  }

  function sendEvent(event) {
    var body = serializeEvent(event)
    if (!body) return
    window
      .fetch(eventsPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
      })
      .catch(function () {})
  }

  function isBridgeEvent(value) {
    return (
      typeof value === 'object' &&
      value !== null &&
      value.type === 'bridge' &&
      (value.direction === 'send' || value.direction === 'receive') &&
      typeof value.protocol === 'string'
    )
  }

  function sendClientIdentity() {
    sendEvent({
      type: 'client',
      userAgent: navigator.userAgent,
      language: navigator.language,
      screen: { w: screen.width, h: screen.height, dpr: window.devicePixelRatio },
      route: window.location.hash || '',
    })
  }

  function captureBridge() {
    window.addEventListener(bridgeEventName, function (event) {
      if (!(event instanceof CustomEvent) || !isBridgeEvent(event.detail)) return
      sendEvent(event.detail)
    })
    sendEvent({
      type: 'lifecycle',
      event: 'load',
      url: window.location.href,
      title: document.title,
    })
    console.log('🟢 WebView debug connected')
  }

  var mode = captureMode()
  window.__voisDebugCapture = mode
  if (mode === 'bridge') captureBridge()
  else {
    runFullClient(voisFullDebugClientSource)
    sendClientIdentity()
    installDiagCapture()
  }

  function elementLabel(node) {
    var tagName = node.tagName || node.nodeName || '?'
    var label = String(tagName).toLowerCase()
    if (node.id) label += '#' + node.id
    if (typeof node.className === 'string' && node.className.trim() !== '') {
      label += '.' + node.className.trim().split(/\s+/)[0]
    }
    return label
  }

  function targetPath(target) {
    var path = []
    var node = target
    while (node && path.length < 3) {
      path.push(elementLabel(node))
      node = node.parentElement
    }
    return path.join(' > ')
  }

  function installDiagCapture() {
    var trail = []
    var scrollTimer = null
    var errorRepeats = {}

    function route() {
      return window.location.hash || ''
    }

    function record(gesture, target, event) {
      var entry = {
        at: Date.now(),
        gesture: gesture,
        targetPath: targetPath(target),
        route: route(),
      }
      trail.push(entry)
      if (trail.length > TRAIL_LIMIT) trail.shift()
      var payload = {
        type: 'gesture',
        gesture: gesture,
        targetPath: entry.targetPath,
        route: entry.route,
      }
      if (event && typeof event.clientX === 'number') {
        payload.x = event.clientX
        payload.y = event.clientY
      }
      sendEvent(payload)
    }

    function emitError(errorSource, message, stack) {
      var text = typeof message === 'string' ? message : String(message)
      var payload = {
        type: 'error',
        message: text,
        stack: typeof stack === 'string' ? stack : '',
        errorSource: errorSource,
        route: route(),
        trail: trail.slice(-ERROR_TRAIL_LIMIT),
      }
      var key = errorSource + '|' + text
      var entry = errorRepeats[key]
      if (entry === undefined) {
        payload.repeatCount = 1
        errorRepeats[key] = { count: 1, timer: null, payload: payload }
        sendEvent(payload)
        return
      }
      entry.count += 1
      entry.payload = payload
      if (entry.timer === null) {
        entry.timer = setTimeout(function () {
          entry.timer = null
          flushErrorRepeat(entry)
        }, ERROR_REPEAT_MS)
      }
    }

    function flushErrorRepeat(entry) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer)
        entry.timer = null
      }
      if (entry.count > 1) {
        sendEvent(Object.assign({}, entry.payload, { repeatCount: entry.count }))
        entry.count = 1
      }
    }

    window.addEventListener(
      'pagehide',
      function () {
        for (var key in errorRepeats) {
          flushErrorRepeat(errorRepeats[key])
        }
      },
      { passive: true },
    )

    window.onerror = function (message, _source, _line, _column, error) {
      var stack = error && typeof error.stack === 'string' ? error.stack : ''
      emitError('window', message, stack)
    }

    window.addEventListener(
      'unhandledrejection',
      function (event) {
        var reason = event && event.reason
        var message = reason && typeof reason.message === 'string' ? reason.message : String(reason)
        var stack = reason && typeof reason.stack === 'string' ? reason.stack : ''
        emitError('unhandledrejection', message, stack)
      },
      { passive: true },
    )

    window.__voisDiagEmitError = function (payload) {
      if (!payload || typeof payload !== 'object') return
      emitError(
        typeof payload.errorSource === 'string' ? payload.errorSource : 'vue',
        payload.message,
        payload.stack,
      )
    }

    function makeListener(gesture) {
      return function (event) {
        record(gesture, event.target, event)
      }
    }

    for (var i = 0; i < GESTURE_KINDS.length; i++) {
      window.addEventListener(GESTURE_KINDS[i], makeListener(GESTURE_KINDS[i]), {
        capture: true,
        passive: true,
      })
    }

    window.addEventListener(
      'scroll',
      function (event) {
        if (scrollTimer !== null) return
        scrollTimer = setTimeout(function () {
          scrollTimer = null
          record('scroll', event.target, event)
        }, SCROLL_THROTTLE_MS)
      },
      { capture: true, passive: true },
    )
  }
})()
