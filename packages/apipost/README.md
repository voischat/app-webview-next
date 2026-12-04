# apipost

Fetch the two ApiPost shares, project them into compact snapshots, diff the live
share against the committed one, and query the contract from the terminal.

The snapshots live in `api-reference/` at the repo root:

| File           | Share             | Covers                                                                 |
| -------------- | ----------------- | ---------------------------------------------------------------------- |
| `subuser.json` | `6d697c60e879000` | `/v2/subuser/*` endpoints (devices, groups, friends, reminders, fence) |
| `account.json` | `6b422693a869000` | `/v2/account/*` endpoints (translation, smart devices, Bluetooth UUID) |

## Commands

```sh
node packages/apipost/src/cli.ts pull     # refresh both snapshots
node packages/apipost/src/cli.ts diff     # compare live shares; 0 same / 1 changed / 2 failed
node packages/apipost/src/cli.ts list     # METHOD /path - name
node packages/apipost/src/cli.ts show device-get-detail
node packages/apipost/src/cli.ts search renew
```

`--source subuser|account` restricts any command to one share. `--json` prints
machine-readable output for `list`, `show`, and `search`. `show` and `search`
exit 1 when nothing matches.

From the repo root, the same commands run as `vp run docs:apipost`,
`vp run docs:apipost:diff`, or `vp run apipost -- <command>`.

The data directory is `api-reference/` at the repo root, resolved from this
package's own path, so the commands work from any cwd.

## Snapshot schema

```ts
export type ApiParam = [key: string, type: string, description: string, required: 0 | 1]

export interface ApiEndpoint {
  name: string
  description?: string
  request?: {
    query?: ApiParam[]
    body?: ApiParam[]
    header?: ApiParam[]
    restful?: ApiParam[]
  }
  responses?: Record<string, ApiParam[]> // example name -> fields
}

export interface ApiSnapshot {
  source: string // https://docs.apipost.net/docs/detail/<issueId>
  issueId: string
  shared: {
    auth: string[] // ['appid','et','sign','token']
    envelope: string[] // ['errcode','errmsg','data']
  }
  endpoints: Record<string, ApiEndpoint> // key: "METHOD /path"
}
```

The projection keeps only `target_type === 'api'` items with a URL. Endpoint
keys use the uppercase method and the pathname, so origins and queries never
enter the snapshot. The shared auth query keys are dropped from `request.query`,
empty request sections are omitted, the shared response envelope rows are
dropped, and the `data.` prefix is stripped from response fields. Params are
tuples sorted by key; endpoints sort by key and examples by name. Example
values, raw bodies, timestamps, and user metadata are not stored.

ApiPost can list two targets with the same method and path: the account share
does that for `translate/change-group`. The map keeps both. The first name in
code-point order keeps the plain key and the later ones get a ` #2`, ` #3`
suffix, so no documented target silently disappears.
