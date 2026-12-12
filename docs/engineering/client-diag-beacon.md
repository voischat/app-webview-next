# Client diag beacon backend contract

Status: proposed and not implemented. The endpoint does not exist yet, and the client ships
fully dead-switched: until ops configures it, the beacon installs no listeners and sends zero bytes.

## Endpoint

`POST /v2/client-diag/batch`, name pending confirmation by the backend owner.

Auth is identical to every other `/v2` call (appid/et/sign/token). The page origin is
`api.voischat.cn/vois-app-webview-next/`, so the call is same-origin and rides the token
layer the page already holds.

## Request

The body is `{ "app": "<APP_VERSION>", "events": [event, ...] }`, JSON with content type
`application/json`. One event:

```json
{ "type": "error", "errorSource": "window", "message": "...", "stack": "...", "route": "/devices/7?token=[redacted]", "ts": 1748779200000, "app": "0.12.28", "client": { "platform": "ios-webview", "engine": "webkit", "engineVersion": "604.1", "osVersion": "16.6" } }
```

## Event fields

| Field        | Type                                                  | Notes                                                  |
| ------------ | ----------------------------------------------------- | ------------------------------------------------------ |
| type         | `"error"`                                             | fixed value                                            |
| errorSource  | `window` / `unhandledrejection` / `vue` / `dropped`   | where the error surfaced; `dropped` summarizes the cap |
| message      | string                                                | scrubbed client-side                                   |
| stack        | string                                                | scrubbed, capped at 1500 chars, empty when absent      |
| route        | string                                                | hash route at error time, scrubbed                     |
| ts           | number                                                | epoch milliseconds                                     |
| app          | string                                                | `APP_VERSION` baked in at build time                   |
| client       | `{ platform, engine?, engineVersion?, osVersion? }`   | parsed from the user agent; platform is `ios-webview`, `android-webview`, `desktop` or `unknown`; engine is `webkit` or `blink` with its major version; `osVersion` is the iOS or Android version, `unknown` on desktop |

## Client-side guarantees

- Credential params (`access-token`, `token`, `sign`, `appid`, `password`) are scrubbed from
  message, stack, and route before anything leaves the page; bare `key=value` matches in
  prose are scrubbed too.
- The shared scrub helper redacts object keys `access-token`, `token`, `sign`, `appid`,
  `authorization`, `password` to `[redacted]`.
- Only error text is sent. No request bodies, no URLs, no gestures, no network events.

## Volume expectations

- Default sampling is 10% (`VITE_DIAG_SAMPLE`), rolled once per page load; a lost roll
  disables the entire session.
- At most 20 events per page session, overflow summarized as one final `dropped` event.
- Flushes trigger at 5 queued events, on a 15s timer, or on pagehide, at most one data flush
  per 15 seconds.

## Activation steps for ops

1. Backend implements and confirms the endpoint path and auth.
2. Set `VITE_DIAG_ENDPOINT` (a non-empty https URL) at build time in `~/.vois/.env`.
3. Optionally set `VITE_DIAG_SAMPLE` (0 to 1, default 0.1).

The beacon activates only when the build is production AND the endpoint env is a non-empty https URL; anything else keeps the app silent.
