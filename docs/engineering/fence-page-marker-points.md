---
description: 'App 的 SOS 消息改为打开位置和围栏页并携带坐标点：入口重写、共享位置模式、位置/共享工具与两个动作。'
---

# 围栏页标记点（SOS 消息入口）

## 目标

App 的 SOS 消息不再打开原生页面，改为打开我们的围栏页面并带来坐标点。页面在地图上标出这些点，并复刻两个入口。

- **位置**：点传入的标记或右侧「位置」工具，打开坐标点面板。
- **共享**：共享就是设备位置。点设备标记或右侧「共享」工具，打开设备面板。
- 两个面板都提供「用户位置」（我的位置）和「导航到 TA」。

最小改动：复用「位置和围栏」页（`apps/website/src/pages/devices/[id]/location.vue`）已有的设备头像标记、`TrackPointPopup`、实时定位和地址查询。有标记点时页面切到共享位置模式，没有时保持原样。围栏编辑器（`[id]/fence.vue`）不动，不新建页面文件。

## 传输：URL query，不走 bridge

结论：坐标点走 **route query**。

| 方案 | 事实 | 判断 |
| --- | --- | --- |
| URL query | 仓库既有约定，页面专属启动参数（`uuid`、`hardware-id`、各类目标 id）由原生启动 URL 直接携带，见 `docs/engineering/bridge-token-redesign.md:42,55`；刷新、深链、DevServer 都能复现；无需原生新协议 | **采用** |
| `get-page-params` | 契约定位是 App 级默认参数（token、theme、lang、login-id 等），`usePageParams` 的 debug adapter 只注入默认集合；页面专属键需要原生塞进 `WebParam`，iOS 未验证；坐标必须编码成扁平字符串 | 不采用 |

补充：

- 坐标不是密钥。唯一不能进 URL 的是 `access-token`，本方案不碰它。
- 「导航到 TA」会离开页面再返回。query 留在 URL 里，返回后页面重新加载仍能画出标记。
- 代价是 URL 长度。标记数量有上限，几个点远低于 WebView 的限制。

## 入口契约（给 App 团队）

```
https://<host>/vois-app-webview-next/#/devices/fence?hardware-id=<deviceId>&markers=114.066800,22.630500;114.070000,22.635000&time=1791954485000&coord=gcj02&address-name=<encoded place name>
```

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `hardware-id` | 是 | SOS 设备 id，和现有原生入口用同一个键 |
| `markers` | 是 | `;` 分隔的 `lng,lat` 对，最多 20 个。第一个是主点，「位置」工具默认打开它。非法对逐条丢弃 |
| `time` | 否 | 主点时间，Unix 毫秒（2026-12-10 与 App 团队确认）。没有则面板不显示时间 |
| `coord` | 否 | `gcj02`（默认）或 `wgs84`。`wgs84` 在页面边界用 `wgs84ToGcj02` 转换后再上地图 |
| `address-name` | 否 | 主点的地点名，App 已解析好的文本，需 URL 编码。有值时面板直接显示，不再反向地理编码；只作用于主点，其余点照旧反查 |

### 路由处理

`/devices/fence` 是原生入口别名，和现有的 `/devices/groups?hardware-id=` 同一类，不是真实路由。

- `router.beforeEach` 调用的 `deviceEntryTarget`（`apps/website/src/utils/device-entry.ts`）新增一条 `/devices/fence` → `/location`。
- 重写目标是 `/devices/<id>/location?markers=…&time=…&coord=…&address-name=…`，带 `replace`，不进历史。`deviceEntryTarget` 现在只返回 `path`，需要把除 id 以外的 query 一起带过去。
- 没有可用 id 时重定向到设备列表，和 groups 入口一致。
- 重写后设备 id 回到路径里，位置页继续用 `route.params.id`，页内其它逻辑不变。

键名沿用 `hardware-id`，和另外两个原生入口一致，一个设备 id 只有一个键名。`deviceEntryTarget` 已经读这个键，只需要加路径映射。

没有有效 `markers` 时页面就是今天的位置和围栏页，围栏和设置工具照旧。

## 数据形状

```ts
/** App 通过 URL 传来的一个点。形状复用 TrackMapPoint，另带入口给出的地点名；
 * 现有的点面板和地图直接消费，不需要适配层。 */
type SharedPoint = TrackMapPoint & {
  /** 主点的地名；其余点为空串，页面用反向地理编码补上。 */
  addressName: string
}

/** 底部面板当前描述的对象。 */
type PopupTarget = { kind: 'device' } | { kind: 'shared'; index: number }
```

`parseSharedPoints(query)` 是纯函数，在路由边界完成：

- 逐条校验有限数字、经纬度范围，去重，截断到 20 条。
- `coord=wgs84` 时 `lng/lat` 转成 GCJ-02，`rawLng/rawLat` 保留原值。
- `radius` 固定 0（面板显示「未提供」），`coordType` 跟随 `coord`。
- `time` 转成本地 `YYYY-MM-DD HH:mm:ss` 显示串，没有就是空串。
- `address-name` 去首尾空白后只挂在主点，其余点为空串；纯空白等同于没传。

页面只消费解析后的 `SharedPoint[]`，不再碰原始 query 字符串。

## 页面行为

### 两种模式

- **普通模式**（无有效 `markers`）：今天的位置和围栏页。设备标记、围栏、我的位置、围栏/设置工具、围栏警告全部不变；面板仍从底部条起手。
- **共享位置模式**（有有效 `markers`）：同一页面，工具和面板换成 SOS 入口的两套。标题保持「位置和围栏」，视觉按现有设计系统。进入页面时面板已经展开并停在主点（SOS 位置 1/n），相机沿现有 focus 路径对准主点；折叠后才露出右侧工具。

### 地图

- 传入的每个点画一个红色定位针（现有 `ic_location_marker.png`），点与点之间不连线。选中的点层级抬高。
- 设备标记、围栏、我的位置沿用现有绘制。
- 相机：围栏和传入点一起 fit，保证主点不被围栏挤出屏幕。没有围栏时 fit 到传入点。
- 标记来自 URL，所以共享位置模式下设备查询在 pending 或失败时都不挡地图。SOS 接收人未必管理这台设备，`geofence-get` 和 `loc-get-realtime-location` 可能回 `errcode 27`；此时没有围栏和设备标记，「共享」禁用，不显示错误页。

### 工具与面板

右侧竖排工具沿用 `MapRailButton`。普通模式为 位置 / 围栏 / 设置，位置按钮刷新一次实时位置（`loc-get-realtime-location`）并打开设备面板；共享位置模式去掉围栏和设置，换成共享：

| 模式 | 工具 | 图标 | 打开 | 数据源 |
| --- | --- | --- | --- | --- |
| 普通 | 位置 | `i-ph-map-pin` | 设备面板，先刷新一次；没有位置时 toast | `useDeviceRealtimeLocation` |
| 普通 | 围栏 | `i-ph-crosshair` | 添加 / 修改围栏 | `getDeviceFence` |
| 普通 | 设置 | `i-ph-sliders-horizontal` | 原地打开轨迹上报设置 modal（fence-entry 模式不显示此按钮） | 无 |
| 共享 | 位置 | `i-ph-map-pin` | 主点的坐标点面板 | `sharedPoints[0]` |
| 共享 | 共享 | `i-ph-share-network` | 设备面板 | `useDeviceRealtimeLocation` 的最后一个实时位置，路由不可用时回退当天轨迹最后一点；两者都没有时禁用 |

面板复用 `TrackPointPopup`，新增一个具名插槽 `actions`，只有传入时才渲染：

- 坐标点面板：地址按 `address-name` → 反向地理编码 → `lng, lat` 的顺序取；有 `address-name` 时不发起反查、不显示骨架。
- 设备面板：今天点设备标记弹出的那个面板，内容不变，多出两个动作。
- 轨迹页不传插槽，外观和行为不变。

交互：

- 共享位置模式进入时即展开坐标点面板并停在主点（SOS 位置 1/n），相机对准主点；普通模式和轨迹页仍从底部条起手。
- 点地图上的传入点，或点「位置」工具，打开坐标点面板。
- 点设备标记，或点「共享」工具，打开设备面板。
- 共享位置模式隐藏围栏警告，也不显示设置按钮（两者都不是 SOS 接收人要操作的东西）。
- 「我的实时位置」状态条保留，「用户位置」依赖同一个实时定位循环。

### 两个动作

**用户位置**：把相机移到手机自身位置。用轨迹页已有的 `focus` 机制（传一个新的点对象触发 watcher）。没有定位时调用 `realtime.start()`，状态条会显示等待或权限提示。

**导航到 TA**：打开到当前面板目标点的导航。第一版用高德 URI API 的路径规划页（[官方文档](https://lbs.amap.com/api/uri-api/guide/travel/route)）：

```
https://uri.amap.com/navigation?from=<myLng>,<myLat>&to=<lng>,<lat>&mode=car&policy=0&src=vois-webview&callnative=0
```

- `from` 只在手机有定位时带上。实测不带 `from` 时高德页面会自己请求浏览器定位，用户要再授权一次。
- `callnative=0` 是文档默认值，这里显式写出。原生容器会把导航原地加载，`callnative=1` 的调起会失败。
- 文档的路径规划参数里没有 `coordinate`，坐标默认就是高德坐标（GCJ-02），和地图一致。
- 在 App 里，原生容器的 `shouldOverrideUrlLoading` 原地加载这个 URL，返回键回到位置页。在浏览器里是普通跳转。
- 2026-12-08 实测，桌面浏览器：该 URI 跳到 `ditu.amap.com/ssr/dir` 的路线规划页，终点已带入，起点为空时页面自己请求浏览器定位。带 `from` 的情况和 App 内的 WebView 行为待验证。

**已知差距**：原生容器把外部 scheme 原地加载，`amapuri://` 不会交给系统（`docs/native/android/v5.0.4+504/webview-container.md:67-70,87-88`）。第一版只能开高德网页导航，不能像原生那样直接拉起高德 App。要原生体验需要 App 增加一个 `open-url` 桥协议，H5 检测到就优先用。这条作为后续 lane，不阻塞本次入口。

## 组件与文件

| 文件 | 改动 |
| --- | --- |
| `apps/website/src/utils/geo/shared-points.ts` | 新增：`SharedPoint`、`parseSharedPoints`（含 `address-name`）、`buildAmapNavigationUrl` |
| `apps/website/src/utils/geo/shared-points.test.ts` | 新增：解析边界、非法值、去重、上限、坐标转换、时间、地点名、导航 URL |
| `apps/website/src/utils/geo/map-subjects.ts` | `MapSubject` 新增可选 `addressName` |
| `apps/website/src/utils/device-entry.ts` | 新增 `/devices/fence` 入口，重写时带上其余 query |
| `apps/website/src/utils/device-entry.test.ts` | 补新入口、query 透传、无 id 回设备列表 |
| `apps/website/src/components/device/MapCanvas.vue` | 新增 `points`、`selectedPointIndex` prop 和 `select-point` 事件；fit 纳入传入点 |
| `apps/website/src/components/device/TrackPointPopup.vue` | 新增 `actions` 插槽；`time` 为空时隐藏时间 |
| `apps/website/src/pages/devices/[id]/location.vue` | 共享位置模式：解析、入口即展开主点面板、地点名优先、工具、面板目标、两个动作 |
| `apps/website/src/pages/devices/[id]/location.test.ts` | 新增：普通模式特征测试 + 共享位置模式（含 `address-name` 与入口状态） |
| `apps/website/src/i18n/locales/{zh-CN,zh-TW,en}.json` | 新增工具、动作文案 |
| `.agents/skills/verify-vois-webview/features/device-location.md` | 补共享位置模式的验收步骤 |

不改 `usePageParams`、debug adapter、bridge 契约、围栏编辑器。

## 提交顺序（一个 lane，一个 PR）

1. **契约与纯函数**：`shared-points.ts`、`device-entry.ts` + 测试。`vp test` 通过。
2. **位置页特征测试**：先给普通模式补 `location.test.ts`（工具、点设备标记弹面板），锁定现有行为，再动页面。
3. **地图标记**：`MapCanvas` 新 prop/事件 + 假 AMap 测试。轨迹页和围栏编辑器测试不回归。
4. **共享位置模式**：`location.vue` + `TrackPointPopup` 插槽 + 页面测试。
5. **i18n 三语**。
6. **验证与文档**：DevServer + ego-browser 证据、截图、vision judge、`vp run ready` exit 0、更新 feature map。

每步先跑对应测试再进下一步；最后在提交树跑 `vp run ready`，要求 exit 0。

## 验收

### 单元与组件

- `parseSharedPoints`：空、单点、多点、缺经度、非数字、越界、重复、超过 20 条、`wgs84` 转换、`time` 有无、`address-name` 有值/缺省/纯空白/重复键/只挂主点。
- `deviceEntryTarget`：`/devices/fence` + id 重写到 `/devices/<id>/location` 并带上 `markers/time/coord/address-name`；无 id 回设备列表；原有两个入口不变。
- 位置页普通模式：面板从底部条起手，工具是围栏和设置，点设备标记弹出的面板没有动作按钮。
- 位置页共享位置模式：进入即展开主点面板（SOS 位置 1/n），折叠后工具才是位置和共享；标记数等于传入点数；点标记或「位置」打开坐标点面板，点设备标记或「共享」打开设备面板；两个面板都有两个动作；设备无轨迹点时「共享」禁用。
- 地点名：带 `address-name` 时面板立即显示该文本且没有地址骨架（证明没发起反查）；不带时出现地址骨架，反查完成后显示地址或坐标回退。
- 动作：「用户位置」后相机中心等于定位点；「导航到 TA」生成的 URL 含正确的 `to`，有定位时含 `from`。
- 轨迹页面板不传 `actions`，渲染结果不变。

### DevServer + ego-browser

- 启动本 worktree 的 DevServer，`scripts/doctor.mjs` 全绿。
- 打开 `#/devices/fence?hardware-id=1848581&markers=114.0668,22.6305&time=1791954485000&address-name=%E6%B7%B1%E5%9C%B3%E6%B9%BE%E5%85%AC%E5%9B%AD`。断言地址栏重写为 `#/devices/1848581/location?markers=…`，进入后坐标点面板已展开在主点（SOS 位置 1/n），地址显示 `深圳湾公园` 且没有地址骨架。
- 点地图收起面板，右侧工具变为位置和共享；点标记、点两个工具，核对弹出的面板。
- 点「我的位置」标签，地图中心等于 debug 定位源的点。
- 点「导航到 TA」，页面导航到 `uri.amap.com/navigation`，`to` 与当前面板点一致；返回后位置页仍画出标记。
- 回归：打开 `#/devices/1848581/location`，工具仍是围栏和设置，围栏警告、我的位置状态条不变。
- 抓 `.tmp/vois-webview-debug/events.jsonl`，报告捕获事件。

### 视觉

- 375×812 截图：共享位置模式、坐标点面板、设备面板。
- 320×568 截图：工具不与指南针、缩放控件重叠，面板不遮住两个动作。
- `judge` agent 对照 Figma 帧确认（需要 Figma 会话）。拿不到会话时按现有设计系统验收，并在 PR 里注明。

### 真机

- App 构建把 SOS 消息的打开地址换成上面的 URL，真机点开一条 SOS 消息。
- 断言：位置页打开、标记画在正确位置、两个工具和两个动作可用、「导航到 TA」能到达高德导航页并返回。
- iOS 的 WebView 对高德页面的行为未验证，真机各跑一遍。
- App 构建未就绪时标记为 pending，不标 passed。

## 未决与假设

1. **「导航到 TA」的原生体验**：需要 App 加 `open-url` 桥协议，另开 lane。
2. **无定位时的高德页面**：不带 `from`，高德页面会自己请求定位。App 的 WebView 是否弹出定位授权未验证。
3. **视觉**：TemPad 会话未连接，间距、图标、按钮按现有设计系统实现，拿到 Figma 会话后按帧校正。
4. **SOS 消息载荷**：假设 App 能提供设备 id 和坐标。坐标是 WGS-84 时传 `coord=wgs84`。
