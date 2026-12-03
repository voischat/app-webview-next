interface AssetsBinding {
  fetch(request: Request): Promise<Response>
}

interface Env {
  ASSETS: AssetsBinding
  /** The `/v2` backend; requests arrive here and leave from the same origin. */
  API_BASE: string
  /**
   * The mainland login broker that serves `/__vois-bridge/*`. It must hold the
   * gateway socket: a Worker cannot keep one alive from Cloudflare's network.
   */
  BRIDGE_ORIGIN?: string
}

const BRIDGE_PREFIX = '/__vois-bridge/'

/** Headers that describe the upstream transfer, not the payload. */
const TRANSPORT_HEADERS = ['content-encoding', 'content-length', 'transfer-encoding']

function upstreamHeaders(headers: Headers): Headers {
  const copy = new Headers(headers)
  for (const name of TRANSPORT_HEADERS) copy.delete(name)
  return copy
}

async function proxy(request: Request, origin: string): Promise<Response> {
  const incoming = new URL(request.url)
  const target = new URL(incoming.pathname + incoming.search, origin)
  const method = request.method
  const response = await fetch(target, {
    method,
    headers: new Headers(request.headers),
    body: method === 'GET' || method === 'HEAD' ? undefined : request.body,
  })
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: upstreamHeaders(response.headers),
  })
}

/** Reject a browser other than this site so the broker is not an open relay. */
function crossOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin === null) return false
  try {
    return new URL(origin).host !== new URL(request.url).host
  } catch {
    return true
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname

    if (path.startsWith('/v2/')) {
      return proxy(request, env.API_BASE)
    }

    if (path.startsWith(BRIDGE_PREFIX)) {
      if (!env.BRIDGE_ORIGIN) {
        // No broker: answer like a static host, so the page hides password sign-in.
        return new Response('Not Found', { status: 404 })
      }
      if (crossOrigin(request)) {
        return new Response('Forbidden', { status: 403 })
      }
      return proxy(request, env.BRIDGE_ORIGIN)
    }

    return env.ASSETS.fetch(request)
  },
}
