---
description: '多语言翻译页按 type 选择引擎来源：好友读 membership，AI 读 skill query。本文记录页面状态、输入解析规则和相关测试，改来源判断前先读。'
---

# 翻译引擎来源的状态模型

多语言翻译页 `/settings/friends/multi-translation` 和群组版本按原生传入的 `{kind}-type` 选择引擎来源。好友类型读账号的 membership 权益，AI 类型读 `{kind}-skill` query。两个来源互不读取对方的数据。解析结果只有两种：可编辑的多语言引擎 3 或 4，或暂不支持。

## 输入契约

| 输入 | 取值 | 结果 |
| --- | --- | --- |
| `{kind}-type` | 缺省，或任何不等于 `2` 的值 | 好友来源，读 `get-membership` |
|  | `2` | AI 来源，读 `{kind}-skill` |
| `{kind}-skill`（AI 来源） | `3` | Google |
|  | `4` | Qwen |
|  | `0` | 旧版关闭行，按 Google 编辑 |
|  | 缺失、空白、`1`、`2`、其他值 | 暂不支持 |
| membership（好友来源） | `3` 或 `4` | 对应引擎 |
|  | `null`，含接口返回的其他值 | 暂不支持 |

`getTranslationMembership` 在 API 边界把 `membership.skill` 收窄为 `3 | 4 | null`。页面不读原始数字。

## 状态图

![翻译引擎来源状态图](/engineering/translation-skill-source.svg)

图形由下面的 Mermaid 源码生成。改完源码后，用 Pele 1.9.0 重新导出 `apps/docs/public/engineering/translation-skill-source.svg`。导出后在 `<svg>` 开头补一个与 viewBox 同尺寸的白色背景矩形，否则深色文档站上看不见连线。

```mermaid
stateDiagram-v2
    state "读取输入" as Inputs
    state "输入错误" as InputError
    state "读取权益" as Membership
    state "权益读取错误" as MembershipError
    state "解析 skill 参数" as Query
    state "读取编辑器数据" as EditorLoad
    state "编辑器读取错误" as EditorError
    state "编辑中" as Editing
    state "暂不支持" as Unsupported

    [*] --> Inputs
    Inputs --> InputError: 账号或 target-id 无效
    Inputs --> Membership: friend-type 缺省或不等于 2
    Inputs --> Query: friend-type = 2

    InputError --> Inputs: 重试

    Membership --> EditorLoad: skill 为 3 或 4
    Membership --> Unsupported: skill 为空
    Membership --> MembershipError: 请求失败
    MembershipError --> Membership: 重试或页面重新可见

    Query --> EditorLoad: skill 为 0、3 或 4
    Query --> Unsupported: skill 缺失或不是多语言值

    EditorLoad --> Editing: target 和语言列表读取成功
    EditorLoad --> EditorError: 请求失败
    EditorError --> EditorLoad: 重试

    Editing --> [*]: 完成或返回
    Unsupported --> [*]
```

“读取输入”包含账号和 target-id 的等待与校验。“解析 skill 参数”是同步的，没有错误状态。“编辑中”重新进入“读取编辑器数据”发生在权益 skill 或 target-id 变化时，见迁移表最后一行。

## 迁移表

| 当前状态 | 守卫或动作 | 下一状态 | 请求或副作用 |
| --- | --- | --- | --- |
| 读取输入 | 账号仍在等待 | 读取输入 | 等待 page params 或账号缓存 |
| 读取输入 | accountId 或 target-id 无效 | 输入错误 | 不发请求 |
| 读取输入 | 输入就绪，`{kind}-type` 不是 `2` | 读取权益 | 请求 `get-membership` |
| 读取输入 | 输入就绪，`{kind}-type` 是 `2` | 解析 skill 参数 | 不请求 membership |
| 输入错误 | 点重试 | 读取输入 | 重读账号 |
| 读取权益 | skill 为 3 或 4 | 读取编辑器数据 | 请求 `get-friend` 或 `get-groups`，并请求 `get-countries-lang` |
| 读取权益 | skill 为 `null` | 暂不支持 | 不发 target 和语言请求 |
| 读取权益 | 请求失败 | 权益读取错误 | 渲染错误和重试 |
| 权益读取错误 | 点重试，或页面重新可见 | 读取权益 | 重发 `get-membership` |
| 解析 skill 参数 | trim 后为 `3` 或 `4` | 读取编辑器数据 | 引擎为 3 或 4 |
| 解析 skill 参数 | `0` | 读取编辑器数据 | 引擎映射为 3 |
| 解析 skill 参数 | 缺失或空白 | 暂不支持 | 不发请求 |
| 解析 skill 参数 | 非 `0`、`3`、`4` | 暂不支持 | 不发请求 |
| 读取编辑器数据 | target 和语言列表都成功 | 编辑中 | 按 target 的 state 播种草稿 |
| 读取编辑器数据 | 任一请求失败 | 编辑器读取错误 | 渲染错误和重试 |
| 编辑器读取错误 | 点重试 | 读取编辑器数据 | 重新请求 target 和语言列表 |
| 编辑中 | 好友类型拨动开关 | 编辑中 | 立即保存；失败时草稿回滚 |
| 编辑中 | 点完成 | 返回上一页 | 保存当前草稿 |
| 编辑中 | 权益 skill 或 target-id 变化 | 读取编辑器数据 | 重新加载并按新引擎播种 |

## 编辑与保存

- 好友类型显示开启开关。拨动开关立即写一次 `change-friend` 或 `change-group`。保存失败时草稿回滚并显示错误。
- AI 类型隐藏开启开关。底部的完成按钮保存当前草稿。
- 保存 body 带编辑器加载时解析出的 `skill`，不重新读 membership。
- `state = 0` 时不带 `source` 和 `target`，由后端清空语言对。
- 草稿按 `kind:accountId:targetId:skill` 播种。关闭行从中文到英文开始。开启行只在两个已存语言都还在当前列表时保留，否则整对回到中文到英文。列表不含中文或英文时，退回列表前两个语言。

## 不变量

1. **来源隔离。** 好友来源只从 membership 取引擎，不读 `{kind}-skill`；AI 来源不请求 `get-membership`。`TranslationMultiPage.test.ts` 的 “takes an AI target engine from the query and skips membership” 和 “reads the engine from membership and ignores a legacy friend-skill param” 覆盖两个方向。
2. **可编辑结果一定是多语言引擎。** `resolveTranslationSkill` 只返回 `3`、`4` 或 `null`。AI query 的 `0` 在解析时映射为 `3`。property test 对任意 query 字符串验证返回非空当且仅当 `0`、`3`、`4`。
3. **暂不支持状态没有副作用。** 该状态不发 target 或语言请求，也不渲染保存 footer。两条 tip 测试覆盖。
4. **保存不重读来源。** 保存使用编辑器加载时的引擎。`saves an AI target with the engine from the query` 覆盖。
5. **应用内跳转保留 AI 的 skill。** 好友链接剥掉 `{kind}-skill`，AI 链接保留。`TranslationProfilePage.test.ts` 覆盖。
6. **语言对不做半保留。** 已存语言对有一个不在当前列表时，草稿整对重置为中文到英文，不保留仍在列表的那一端。`TranslationMultiPage.test.ts` 的 “resets a stored pair the membership language list no longer supports” 覆盖。property test 验证全支持保留、部分缺失重置。

## 代码位置

| 位置 | 职责 |
| --- | --- |
| `apps/website/src/utils/translation-setting.ts` | `parseTranslationTargetType`、`resolveTranslationSkill`、草稿播种 |
| `apps/website/src/utils/translation-api.ts` | membership 边界解析，`change-friend` / `change-group` 的 body 规则 |
| `apps/website/src/components/settings/TranslationMultiPage.vue` | 页面状态和查询接线 |
| `apps/website/src/components/settings/TranslationProfilePage.vue` | 跳转链接的 query 规则 |

## 复核方式

```sh
cd apps/website
vp test run src/utils/translation-setting.property.test.ts src/utils/translation-setting.test.ts src/components/settings/TranslationMultiPage.test.ts src/components/settings/TranslationProfilePage.test.ts
```

浏览器复核按 `.agents/skills/verify-vois-webview/features/translation-settings.md` 的多语言步骤执行。可测的差异是语言列表长度：AI 类型加 `friend-skill=4` 返回 29 种语言，`3` 和 `0` 返回 140 种；好友类型的长度跟随 membership。捕获里 AI 类型不应出现 `get-membership`。

## 边界

- 本文只覆盖 H5 页面。后端是否允许 AI 类型使用 query 里的引擎，由后端决定。
- 现有原生入口和历史实现把 `2` 作为 AI 标记，其他值按好友处理。
- `friend-skill=0` 是旧版关闭语义，当前按 Google 编辑。后端如果只发 `3` 和 `4`，删除这一分支即可。
- 群组版本复用同一套解析，只是把 `friend-` 换成 `group-`。
