---
description: '翻译接口的当前契约与待确认项：以 api-reference/account.json 和 diff 为准。'
---

# 翻译接口

## 来源

- 快照：`api-reference/account.json`，12 个 `/v2/account/*` 接口。
- 刷新：`vp run docs:apipost`。
- 对比：`vp run docs:apipost:diff`。
- 查询：`vp run apipost -- show get-countries-lang`、`vp run apipost -- search 翻译`。
- 字段级契约：`apps/website/src/api/translation.ts`、`apps/website/src/api/bluetooth.ts`。
- 页面如何按 `friend-type` 选择引擎来源：[/engineering/translation-skill-source](/engineering/translation-skill-source)。

## 当前契约

- `get-membership` 的 body 是 `{ user_id }`，返回 `data.membership.skill`：`3` 谷歌翻译，`4` 千问翻译；缺失或其他值表示账号没有多语言翻译权益。不传 `user_id` 时 106 后端返回 `errcode: 20 参数错误`（传空对象是 `errcode: 27 权限受限`）。
- `get-countries-lang` 的 body 是 `{ skill }`：`3` 谷歌翻译（140 种语言），`4` 千问翻译（29 种语言）。ApiPost 字段表写的 `type: 0|1` 是文档错误。
- `change-friend` / `change-group` 保存 `skill: 3|4`。`state: 1` 时带 `source` / `target`；`state: 0` 时不带语言对，让后端清空，避免缓存上一次的选择。
- 列表、成员、智能设备、蓝牙 UUID 的字段与 app 类型一致。

## 待确认

- `get-membership` 的响应字段表已在 2026-12-09 更正为 `membership.skill`，请求 body 示例 `{ "user_id": 441 }` 现在以 `bodyExample` 逐行进入快照，两者都可在 diff 中看到；示例里的注释也原样保留。请求字段表仍是空占位行，字段级元数据待后端补。
- 106 集成后端（`http://192.168.0.106`，2026-12-09 实测）为测试用途把 `skill` 在 3、4 之间逐次切换：同一账号连续调用会交替返回 3 和 4。`get-countries-lang` 在 3 下返回 140 种语言、4 下返回 29 种。
- 生产 `api.voischat.cn` 目前对 `get-membership` 返回 404，线上行为未验证。
- `change-group` 关闭是否接受 `state: 0`，还是只认 `skill: 0`。
- `change-friend` / `change-group` 的 ApiPost 字段表仍只列 0–3，文档待补。
- 建议的 `/v2/ai-translation/*`（VIP / Token）仍全部 404，未实现。

## 文档质量

ApiPost 多数接口只有 body 示例，没有字段表。快照存字段元数据和 body 示例原文（逐行，保留注释），详细行为以实际响应和 app 类型为准。
