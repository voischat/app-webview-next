# API 契约快照

两个 ApiPost 分享的紧凑快照，只保留 diff 需要的字段：方法、路径、请求参数元数据、请求 body 示例、响应字段元数据。字段是 `[key, type, description, required]` 元组，`required` 为 `1` 或 `0`。请求 body 示例按原始文本逐行保留（一行一个数组元素），示例里的注释也是文档的一部分；响应示例值、目录树和用户信息都不落盘。

| 文件           | 分享              | 接口                                                         |
| -------------- | ----------------- | ------------------------------------------------------------ |
| `subuser.json` | `6d697c60e879000` | 46 个 `/v2/subuser/*` 接口（设备、群组、好友、提醒、围栏、轨迹、流量卡） |
| `account.json` | `6b422693a869000` | 12 个 `/v2/account/*` 接口（翻译、智能设备、蓝牙 UUID）       |

快照由独立的 `apipost` CLI（npm 包 `apipost-diff`）拉取和投影：

```ts
type ApiParam = [key: string, type: string, description: string, required: 0 | 1]

interface ApiEndpoint {
  name: string
  description?: string
  request?: {
    query?: ApiParam[]
    body?: ApiParam[]
    bodyExample?: string[] // 请求 body 示例原文，一行一个数组元素
    header?: ApiParam[]
    restful?: ApiParam[]
  }
  responses?: Record<string, ApiParam[]> // 示例名 -> 字段
}

interface ApiSnapshot {
  source: string // https://docs.apipost.net/docs/detail/<issueId>
  issueId: string
  shared: {
    auth: string[] // appid, et, sign, token
    envelope: string[] // errcode, errmsg, data
  }
  endpoints: Record<string, ApiEndpoint> // key: "METHOD /path"
}
```

共享的 auth 查询参数和响应 envelope 行会被去掉，响应字段的 `data.` 前缀也会去掉；空请求段、空示例和空响应整体省略。参数按键排序，接口按 key 排序，示例按名称排序。ApiPost 可以给出方法、路径相同的两个目标（account 分享的 `translate/change-group` 就是如此），此时按名称排序后，第一个保留原 key，后续加 ` #2`、` #3` 后缀，避免丢接口。

```sh
apipost pull                 # 刷新两个快照（即 vp run docs:apipost）
apipost diff                 # 只比较，不写文件；0 无变化 / 1 有变化 / 2 失败（即 vp run docs:apipost:diff）
pnpm exec apipost list       # 列出所有接口：METHOD /path - name
pnpm exec apipost show device-get-detail
pnpm exec apipost search renew
```

`--source` 接受逗号分隔的分享 id，只处理这些分享（如 `--source subuser` 或 `--source subuser,account`）；`--json` 输出机器可读结果。

diff 是主要使用方式。字段级契约在 `apps/website/src/utils/*-api.ts`；`docs/api/` 只保留当前待办和待确认项。