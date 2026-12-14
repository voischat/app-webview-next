---
description: '两个新桥接协议的设计与 H5 接入：get-feature-support 能力查询、navigate-to 原生导航；feature flag、回退矩阵、上线顺序与验收。字段定义以 /native/bridge-contract 的 3.11、3.12 为准。'
---

# Feature support 与「导航到 TA」桥接设计

> 2026-12-11。本文设计两个协议，准备发给原生同事实现。完整字段、错误码和测试向量写在 [/native/bridge-contract](/native/bridge-contract) 的 3.11、3.12 节；本文说明为什么这样设计、H5 怎么接、按什么顺序上线。

## 要解决的问题

H5 现在判断一个桥接功能是否可用，只能真的调用一次，再匹配 `Unsupported type: <type>`。这个办法有两个缺点：

1. UI 已经显示，用户点下去才知道不支持。
2. 每加一个功能，都要先发一条可能失败的探测请求。

「导航到 TA」现在是 `https://uri.amap.com/navigation?...` 网页。用户要的是打开手机上的地图 App 直接导航。网页不知道 iOS 和 Android 各装了哪个地图 App，也不该承担 scheme 差异。

两个协议各解决一个。

## 1. `get-feature-support`

### 数据形状

请求：

```json
{ "type": "get-feature-support", "data": { "features": ["open-session", "navigate-to"] } }
```

响应：

```json
{
  "type": "get-feature-support",
  "errcode": 0,
  "errmsg": "",
  "data": { "features": { "open-session": true, "navigate-to": false } }
}
```

功能键就是协议名，和 `BridgeType` 一一对应。`true` 表示构建注册了 handler 并按契约实现。它不保证单次操作成功。

### 为什么不用版本号

版本号在灰度、热修、双端不同步时不可靠。`get-feature-support` 直接回答能力，和现有「能力探测靠应答，不靠版本号」的约定一致。逐调用的 `Unsupported type` 处理保留，作为兜底。

### H5 三态

| 探测结果 | 含义 | 用法 |
| --- | --- | --- |
| `true` | 构建实现了该协议 | 调用原生；显示依赖原生能力的 UI |
| `false` | 构建明确不支持 | 视为不支持 |
| 查询失败（超时、旧构建、响应缺 `features`） | 未知，同样视为不支持 | 显示门控直接隐藏；有回退的走回退 |

只有明确的 `true` 才启用原生路径或显示门控 UI；`unknown` 与 `false` 一律按不支持处理。第一个需要 flag 的页面触发查询，模块级缓存；5 秒超时，不阻塞首屏。页面先按不支持渲染（隐藏或走回退），答案为 `true` 后再恢复。

三态只对 `APP_FEATURES` 里的 gate 键成立。历史协议不参与查询，见下方功能 flag 表。

非原生 WebView（UA 不是 Android / iOS，或调试服务器注入的 WebView）进入模拟模式：全部功能键先按 `true` 本地填充。没有桥的普通网页不发任何请求；有调试桥时（DevServer、调试服务器注入的 WebView）探测照常发送一次，应用的调试层把一份全 `true` 的 `data.features` 覆盖到调试桥的 `{errcode:0,data:{}}` 应答上，capture 里能看到一次真实的问答，状态与本地填充一致；调试桥缺席或应答超时/失败时回退本地填充。`/feature-support` 查询页会显示横幅说明这是模拟状态。

原生 UA 上的调试服务器可以关掉这层模拟。`/feature-support` 页的「调试模拟」开关写入 localStorage `vois-feature-simulation=off` 并 reload：`featureMode()` 变为 `native`，`get-feature-support` 的应答不再被补全，页面显示原生真实状态；调试采集和桥事件仍照常记录，因为 `isWebviewDebug()` 不变，只是 `mergeDebugFeatureAnswer()` 跳过合并。桌面调试服务器不受这个开关影响。

### 响应解析

- `errcode: 0` 且 `data.features` 是对象：按对象取值。请求过但对象里缺的键按 `false` 处理。
- `errcode: 0` 但 `data.features` 缺失或不是对象：按探测失败处理，不当作全部 `false`。调试桥目前对未知 type 就回 `{errcode:0,data:{}}`；DevServer 上调试层会在页面解析前把 `data.features` 补全，这条规则兜住其余来源。
- 非 0 或超时：按探测失败处理。

### 功能 flag 表

`APP_FEATURES` 只保留需要 gate 的协议键：`open-session`、`navigate-to`，外加查询协议自身 `get-feature-support`。其余九个历史协议——`ios-app-prepay`、`close-page`、`get-page-params`、`start-location`、`get-location`、`get-permissions`、`write-clipboard`、`read-clipboard`、`wechat-app-prepay`——在所有受支持的 App 构建里都已实现，H5 直接按支持处理，不再查询 flag。

| 功能键 | 依赖的 UI | 不支持时 |
| --- | --- | --- |
| `open-session` | 设备详情「发起聊天」 | 隐藏；仅探测明确为 `true` 时显示，`unknown` 与 `false` 都视为不支持 |
| `navigate-to` | 位置页 / 轨迹页「导航到 TA」 | 按钮始终显示；仅明确 `true` 走 `navigate-to`，`unknown`/`false` 直接网页导航 |

历史协议的兜底是逐调用的：原生没有注册 handler 时按 `Unsupported type: <type>` 应答，H5 在调用点处理——剪贴板回退浏览器剪贴板，页面参数退回空值；定位进入可重试的错误态，App WebView 内没有可靠的浏览器定位回退，普通桌面浏览器仍走浏览器定位。

### 5.1.1 证据与生产回退问题

2026-12-14 真机证据（VoisChat 5.1.1，Android 10，WebView Chrome 92）：`get-feature-support` 回 `{"errcode":-1,"errmsg":"Unsupported type: get-feature-support","data":{}}`，但同一构建里 `get-permissions(location)` 回 `true`、`start-location` 回 `0`、`get-location` 回 `0` 并返回真实定位。也就是说 5.1.1 没有实现查询协议，九个历史协议却全部可用。

旧版 H5 把 `start-location` / `get-location` 也挂在查询结果上，生产环境因此始终把桥接定位判为不支持，回退到 App WebView 内的浏览器定位并弹出拒绝提示；DevServer 的调试层把全部 flag 模拟为 `true`，所以本地看不到这个问题。修复方式就是把九个历史协议移出 catalog：它们按支持处理，逐调用的 `Unsupported type` 应答是唯一兜底。

这张表是 H5 的策略，不是协议的一部分。协议只回答能力。

## 2. `navigate-to`

### 数据形状

请求：

```json
{
  "type": "navigate-to",
  "data": {
    "longitude": 114.0668,
    "latitude": 22.6305,
    "coordType": "gcj02",
    "name": "深圳市南山区科技园",
    "address": "广东省深圳市南山区…"
  }
}
```

响应：

```json
{ "type": "navigate-to", "errcode": 0, "errmsg": "", "data": {} }
```

### 坐标

H5 只发送终点，坐标是 GCJ-02 地图坐标，`coordType` 显式写 `gcj02`。原生不得二次偏移。

终点用面板当前点的 `point`（地图坐标，已是 GCJ-02），不要用 `rawLng` / `rawLat`。

起点由原生使用自己的当前位置（self location）。H5 不传起点，也不需要在调用前取 `myMarker`。网页回退仍然用现在的 `buildAmapNavigationUrl(point, myMarker)`，那里保留 `myMarker` 作为 `from`。

### H5 类型

```ts
import type { BridgeFn, BridgeProtocolMap } from '@vois/webview-bridge'

export interface NavigateToRequest {
  longitude: number
  latitude: number
  coordType: 'gcj02' | 'wgs84'
  name?: string
  address?: string
}

declare module '@vois/webview-bridge' {
  interface BridgeProtocolMap {
    'get-feature-support': BridgeFn<
      { features?: readonly string[] },
      { errcode: number; errmsg: string; data?: { features?: Record<string, boolean> } }
    >
    'navigate-to': BridgeFn<NavigateToRequest, { errcode: number; errmsg: string }>
  }
}

/** 只有需要 gate 的协议进入 catalog；其余协议按支持处理。 */
export const APP_FEATURES = [
  'open-session',
  'get-feature-support',
  'navigate-to',
] as const satisfies readonly (keyof BridgeProtocolMap)[]

export type FeatureKey = (typeof APP_FEATURES)[number]
```

### H5 点击流程

```
能力 true            → navigate-to（5s 超时） → 成功：结束
                                            → 失败：网页回退
能力 false 或未知    → 网页回退
```

网页回退就是现在的 `buildAmapNavigationUrl` + `openExternalUrl`，不改。按钮始终显示，因为网页回退在所有构建上都可用。

### 成功与失败

- 成功只表示导航界面已经呈现，不表示用户走完了路线。
- 原生在拉起地图 App 前应答，避免 WebView 切后台后回调丢失。
- 没有地图 App 且没有 App 内导航时回 `navigation unavailable`，H5 回退网页。
- 原生不关闭 WebView。

## 3. H5 改动点

| 文件 | 改动 |
| --- | --- |
| `apps/website/src/bridge/feature-bridge.ts` | 新增：能力查询、三态缓存、响应解析 |
| `apps/website/src/bridge/navigation-bridge.ts` | 新增：`navigate-to` 调用、超时、失败分类 |
| `apps/website/src/pages/devices/[id]/location.vue` | 「导航到 TA」改走 `navigate-to`，保留网页回退 |
| `apps/website/src/pages/devices/[id]/track.vue` | 同上 |
| `apps/website/src/pages/devices/[id].vue` | 「发起聊天」按 `open-session` flag 显示 |
| `apps/website/src/utils/geo/shared-points.ts` | 网页回退 URL 不变 |

`@vois/webview-bridge` 的类型映射用 `declare module` 扩展，不需要改包本身。

## 4. 原生实现清单

### Android

1. `BridgeType` 加 `get-feature-support` 和 `navigate-to`。
2. `get-feature-support` 从 `jsBridgeHandlerMap` 的键集合生成布尔表；未知键回 `false`。
3. `navigate-to` 解析并校验终点坐标，用 `resolveActivity` 选择高德或百度，拉起前应答；起点用 App 自己的定位。
4. 没有可用地图 App 时回 `-1 "navigation unavailable"`。
5. 旧构建不需要改，H5 会把 `Unsupported type: <type>` 当不支持。

### iOS

1. `uniBridgeCall` 的分发加两个 case。
2. `get-feature-support` 从 handler 注册表生成答案。
3. `navigate-to` 用 `canOpenURL` 检查 `iosamap` / `baidumap`，再 `openURL`；起点用 App 自己的定位。
4. 旧构建的 `{ "success": false, "message": "Unknown action" }` 会被 H5 当作不支持。
5. 两个地图 App 都没装时的兜底（Apple Maps）由产品决定。

## 5. 上线顺序

1. H5 先发：`unknown` 视为不支持——门控 UI 隐藏，`navigate-to` 直接网页回退，逐调用的 `Unsupported type` 兜底保留。
2. 原生实现并发布。
3. 需要 flag 的新 UI 再打开；已有网页回退的 UI 不依赖原生。

这个顺序保证任何一端先发都不会坏。

## 6. 验收

### 单元测试

- `get-feature-support`：有效响应、缺失键、非布尔值、超时、旧构建错误串、`data.features` 缺失。
- 三态缓存：同一 WebView 只查一次；失败后不重复轰炸。
- `navigate-to`：扁平请求形状、5 秒超时、`Unsupported type`、`navigation unavailable`、网页回退 URL 不变。

### DevServer

- 调试桥对 `navigate-to` 回 `0`；capture 里能看到 send 记录。
- 调试桥对 `get-feature-support` 回 `{errcode:0,data:{}}`，应用的调试层在页面解析前把 `data.features` 补成全 `true`，所以 DevServer 上 capture 能看到一次 `get-feature-support` 问答。
- 非原生 WebView 走模拟模式：有调试桥时探测发送一次（send / receive 各一条，answer 带全 `true` 的 3 键表）；没有桥的普通网页不发请求、本地填充。两种情况下全部键都按 `true`，flag 门控的 UI（「发起聊天」等）直接显示。`/feature-support` 页显示模拟横幅。若要验证 `true` / `false` 分支，给调试桥补一个真实答案，或在单元测试里覆盖。

### 真机

- 2026-12-11，Android 5.1.1（code 511）实测：probe 回 `open-session: true` / `navigate-to: true`；H5 发送完整 payload（`longitude`、`latitude`、`coordType`、`name`、`address`），原生回 `0` 并弹出「选择地图应用」（高德 / 百度 / 腾讯 / 交给系统）。
- 高德地图：起点「我的位置」，终点为逆向地理地址，驾车。
- 百度地图：起点「我的位置」，终点识别为「深圳艾为电气技术股份有限公司」，42 米 / 1 分钟。
- 只装 Google Maps 时：打开 Google Maps，落点为 GCJ-02 对应的 WGS-84。
- 腾讯地图：操作者实测可用；「交给系统」未测。
- iOS：`canOpenURL` 分支未测；确认高德和百度的 scheme。
- 旧构建：点「导航到 TA」仍打开网页导航；「发起聊天」按钮隐藏（探测未知视为不支持），升级提示保留为点击兜底。
- 起点：导航从 native 自己的当前位置出发，而不是 H5 记录的旧位置。
- 证据在 `apps/website/.tmp/verify/navigate-to/android/`。

## 7. 开放问题

1. Android 用 App 内地图页还是外部地图 App？两者都符合契约，产品定。
2. iOS 是否接受 Apple Maps 作为最后兜底？中国区坐标系需要确认。
3. 是否要在 `get-feature-support` 里返回 App 版本供日志使用？协议不依赖它，先不加。
