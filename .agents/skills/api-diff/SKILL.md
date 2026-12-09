---
name: api-diff
description: 'Compare the live ApiPost shares with the committed JSON snapshots and report what changed. Run after the backend announces a change, before changing an endpoint type or status enum, before a release, or when a field meaning looks stale.'
---

# API diff

`api-reference/` holds two compact snapshots. They keep only the fields the diff compares, so git stays readable and the diff command is the main interface.

| File           | Share            | Covers                                                                 |
| -------------- | ---------------- | ---------------------------------------------------------------------- |
| `subuser.json` | `6d697c60e879000` | 44 `/v2/subuser/*` endpoints (devices, groups, friends, reminders, fence, track, SIM) |
| `account.json` | `6b422693a869000` | 11 `/v2/account/*` endpoints (translate, smart devices, Bluetooth UUID) |

## Run it

```sh
vp run docs:apipost:diff
```

Exit 0 means both live shares match the snapshots. Exit 1 means differences, printed below. Exit 2 means the pull or a snapshot read failed. The command pulls the live shares, compares in memory, and never writes files.

Refresh the snapshots with:

```sh
vp run docs:apipost
```

## Read the output

Each source prints its own block. Changed endpoints come first. A block starts with `name` or `description` when those changed, then per-parameter lines scoped as `request query`, `request body`, `request header`, `request restful`, or `response <example>`. A nested line shows `field: old -> new` for `type`, `description`, and `required`. A `request bodyExample` block lists the changed example lines (`+`, `-`, or `line N: old -> new`); the snapshot stores the example verbatim, one entry per line, so comments in it survive. Added and removed endpoints and parameters are marked as such. The snapshots store response fields relative to `data`, and drop the shared `auth` query keys and the `errcode`/`errmsg`/`data` envelope.

## Query the snapshots

```sh
vp run apipost -- list
vp run apipost -- show device-get-detail
vp run apipost -- search renew
```

Add `--source subuser` or `--source account` to narrow the search, and `--json` for machine-readable output.

## What to do next

1. `vp run docs:apipost` refreshes both snapshots.
2. Update the TypeScript types and status registries in `apps/website/src/utils/*-api.ts`. Renewal orders live in `device-api.ts`; translation lives in `translation-api.ts`.
3. Run `vp test`, then `vp run ready`.

## Limits

The command compares the documented contract in each share, not the server. Undocumented behavior and server-only changes stay invisible. Field order is not semantic, and example values are not stored or compared.
