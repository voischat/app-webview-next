# Device groups

A device's group page lists the groups it created and joined, and leads to a group's detail, its members, and the two ways to add a group.

## Sub-features

- `groups-created` lists 我创建的 with each group's name and 微喇号; an empty section shows 无.
- `groups-joined` lists 我加入的 the same way.
- `groups-add-entry` offers 从管理员通讯录添加 and 按条件查找添加.
- `groups-open` opens the group detail.
- `group-detail` shows the group avatar (owner can change it with the 修改群头像 cropper), 群号, the 群名 row (owner only, editable), the 群昵称 row (editable), a `群成员列表(N 人)` link to the members, and 解散群组 (owner) or 退出群组 (other members) behind a danger confirm modal.
- `group-members` lists 群管理员 and 成员 sections (a section heading renders only when that section has members), with 搜索成员 and 添加成员. Each row shows the member's 群昵称 (else `nick`, else 微喇号) over its 微喇号 and opens the member detail. A group manager's member rows swipe open one circular 移出群聊 action (never on the device's own row); confirming 将{name}移出群聊？ runs `group-member-delete` and toasts 成员已移除。
- `group-member-detail` shows one member's avatar, name, 微喇号, and 群昵称, and — for a manager (the device created the group or is an admin) viewing another member — 转让群主 and 移出群聊, each behind a confirm modal.
- `groups-add-list` lists 可直接加入的群组 and 需审批的群组 from the manager address book behind a 搜索群组 field; the page also reads `group-get-all` to mark groups the device already joined. Tapping any group row opens the shared 加入群组 confirm modal (body 确定加入群 {group}？, 取消 / 确认); a 需审批的群组 additionally requires a 申请理由 textarea (placeholder 请输入加群理由; an empty confirm shows 此项不能为空。). Confirming an audit group marks it 待审核 and toasts 已提交申请，等待审核。 without leaving; a direct join toasts 设备已加入群组。 and returns to the previous page.
- `groups-search` searches a group by 群号.

## How to get to it (user POV)

- Device detail → 群组管理 (in-app link).
- Open `#/devices/<id>/groups` directly; native deep-links device pages this way.
- From the groups page: 从管理员通讯录添加 → `/groups/add`, 按条件查找添加 → `/groups/search`.
- From a group row → `/groups/<groupId>`; from its 群成员列表 → `/groups/<groupId>/members`.

## Driving it with ego-browser

Preconditions:

- The device-detail preconditions, plus a device id that owns or joined at least one group.
- These pages answer from the real `subuser/*` endpoints.

- **Open.** From device detail choose 群组管理, or run `await page.goto("http://localhost:3021/#/devices/<id>/groups")`. The capture gains `POST /v2/subuser/group-get-all` with `errcode: 0`, and the header reads 群组管理.
- **Read the sections.** `main` shows 我创建的 and 我加入的; each group row is a button whose text contains that group's `name` and `num`. A section with no groups shows 无; with zero groups in the response the whole list is replaced by 暂无群组。 and the two headings do not render.
- **Agree with the capture.** Rows under 我创建的 match `responseBody.data.groups` entries with `is_creator: true`, and rows under 我加入的 match the rest. An empty heading with groups in the response is the finding.
- **Add entries.** Both links exist: `loc=role:link[name="从管理员通讯录添加"]` with href `#/devices/<id>/groups/add`, and `loc=role:link[name="按条件查找添加"]` with href `#/devices/<id>/groups/search`.
- **Add list.** Choose 从管理员通讯录添加. The header reads 从管理员通讯录添加, the capture gains `POST /v2/subuser/manager-get-all-group` and `POST /v2/subuser/group-get-all`, and `main` has a 搜索群组 field and splits into 可直接加入的群组 (无 when empty) and 需审批的群组, where a group the device already joined carries 已加入. Tap a 需审批的群组 row: the 加入群组 dialog opens with a 申请理由 textarea and 取消 / 确认; press 取消 (never 确认 — it writes a join application). Applying to an audit group marks it 待审核 and toasts 已提交申请，等待审核。; a direct-join confirmation returns to the previous page.
- **Search.** Choose 按条件查找添加: the header reads 按条件查找添加, `main` shows 搜索 and 请输入群号进行搜索。, and no call is made until the search runs.
- **Group detail.** Choose a group row. The URL becomes `#/devices/<id>/groups/<groupId>`, the header is the group's display name (trimmed `name`, else `num`), and `main` shows the avatar (an owner's avatar button is 修改群头像), 群号, 群名 (owner only), 群昵称 (暂未设置 when unset), `群成员列表(N 人)`, and 解散群组 for the creator or 退出群组 for other members — each opens a danger confirm modal.
- **Members.** From the group detail choose 群成员列表. The URL becomes `#/devices/<id>/groups/<groupId>/members`, the header reads 群成员, and `main` shows 搜索成员, 添加成员, then 群管理员 / 成员 sections — a section heading renders only when that section has members — with one row per member showing its 群昵称 (else `nick`, else 微喇号) and 微喇号. Above 60 rows a section renders only its visible window (the row count no longer matches the member count; `aria-hidden` spacer rows fill the gap). The capture gains `POST /v2/subuser/group-member-get-all`. Swipe a member row left (manager only) to reveal the circular 移出群聊 action; tapping it opens the confirm 将{name}移出群聊？ with 取消 / 确认 — stop at 取消 (removal is a real write). A non-manager sees no 移出群聊 button at all.
- **Member detail.** Choose a member row: `#/devices/<id>/groups/<groupId>/members/<memberId>` shows the avatar, name, 微喇号, and 群昵称; when the device manages the group, 转让群主 and 移出群聊 sit behind confirm modals (移出 excludes the device's own account).
- **Proof.** Write `apps/website/.tmp/verify/device-groups/mode-R/groups.aria.txt`, `groups.png`, `detail.aria.txt`, `members.aria.txt`, and `agreement.json` with `{ created: N, joined: M, apiGroups: N + M, memberCount: N }` — counts only, no member names.

## Gotchas

- The group detail is composed from `subuser/*` only: `group-get-all` plus `group-member-get-all`. No `/v2/group/info` call exists in the app any more; a 404 for it is not expected and would be a stale build.
- Two groups can share a display name. Address a row by name plus 微喇号, or by the URL it opens.
- `group-get-all` is scoped by the device's `user_id`; this is not the account-wide list at `#/settings/groups` (different page, different call).
- With no groups the empty state 暂无群组。 replaces the rows and both headings; with one empty section that section shows 无. Report that state as observed and skip the row assertions rather than inventing a group.
- Members above 60 rows per section are windowed: the rendered row count is smaller than the member count and `aria-hidden` spacer rows carry the missing height. Assert the visible rows and the count label, not a full row count.
- The 移出群聊 swipe action renders only for a group manager (`is_creator` or admin) and never on the device's own row; for a plain member account the rows do not swipe at all (the row has zero actions, so `SwipeActionsRow` attaches no pointer handling and dragging it produces no transform; observed live: 27 member rows, 0 `移出群聊` buttons). Record that prerequisite as unmet instead of reporting a missing button.
- 解散群组, 退出群组, 添加成员, 移出群聊, and 转让群主 are writes against real groups; verifying them needs an isolated backend, which this page does not currently have.
