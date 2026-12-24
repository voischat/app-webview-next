# 设备管理：现状与缺口（唯一现状文档）

> 2026-11-10。本文描述**当前 main 与在途 lane** 的实际状态；历史计划、逐屏清单与验证细节见文末索引。
> 状态：设备管理的 H5 复刻与 native UI/UX 对齐**已并入 main 并推送**（`714668c`）；充值续费 lane（按设备微信支付、待续费设备入口）已并入 main。
> 2026-12-04：设备详情新增底部「发起聊天」CTA，`open-session` 协议已定义；原生 Android 5.1.0+510 / iOS 5.0.3 尚未实现该 type，当前构建点击提示升级 App。详见 `docs/native/bridge-contract.md` 第 3.10 节。
> 2026-12-11：CTA 改按 `get-feature-support` 的 `open-session` flag 门控，仅明确 `true` 显示（unknown/false 隐藏）；同一规范覆盖 `navigate-to`（unknown 直接网页回退）。原生 5.1.1（code 511）实测 probe 回 `true`。
> 2026-12-24：设备列表新增「添加设备 → 输入配对码」入口与配对码绑定页（复用 Weila Web SDK 的绑定命令，只做配对码，不含扫码/BLE）。生产 WebView 仍缺 SDK 会话凭据，页面显示「绑定不可用」；完成路径需真机配对码验证。详见 `docs/engineering/device-chat-parts.md` 的凭据结论。

## 已完成（按屏，数值为实测）

### 设备列表

- 根 tab 页**无返回键**；「已连接设备」分组标题下逐行列设备，行 = 头像 + 昵称 + 型号，整行可点。Header 右上角「待续费设备」进入待续费列表，始终显示。
- 顶部新增「添加设备」分组和「输入配对码」行，进入 `#/devices/bind`；列表为空时入口仍然显示。

### 设备绑定（配对码）

- 页面标题「配对码」：标题「手动设置」、6 位数字输入框、「输入设备上显示的6位配对码」提示、全宽「配对」按钮。输入框只收数字，输入前进、退格回退，粘贴/自动填充整串分发；打开时聚焦第一个空位。
- 不足 6 位提交显示「绑定设备验证码不完整」并标红全部输入框、聚焦第一个空位，不发请求；修改输入即清除错误。
- 提交后显示「等待设备接受…」并禁用输入和按钮，直到设备应答：接受 → 刷新设备列表并进入 `/devices/<userId>`（子设备 `extensionType=1` 进入 `/devices/<userId>/groups`）；拒绝 → 「设备拒绝绑定」；服务端结果码 30 → 「验证码错误」，其他错误显示服务端消息或「绑定失败，请重试」，回到可编辑并聚焦最后一位。
- 会话不可用（无凭据 / 被踢）显示「绑定不可用」与重试；生产 WebView 还没有 Web SDK 会话凭据，与网页聊天同一阻塞。

### 设备详情

- 标题固定「设备详情」；头部 = 头像（半透明白盘 + 不透明铅笔角标，60% 白底，群详情为 60% `bg-primary`）+ 昵称（重命名铅笔）+ 激活时间小字。
- 四张卡：信息卡 / 管理卡 / 位置卡（共享位置开关领行）/ 解除绑定卡；**卡间距 12**，信息行 **36**，菜单行 **56**。
- 解除绑定是**红字行**，弹窗「提示 / 是否解除绑定设备？ / 取消 · 确定」。
- 菜单能力门控已落地（详情口径）：按 `device-get-detail` 的 `location_support` / `reminder_support` 隐藏 共享位置 行与 提醒 行（缺字段视为支持）；`manager-get-all-device` 的相反值已无消费者。
- 底部「发起聊天」CTA：48 高、全宽，按 `get-feature-support` 的 `open-session` flag 显示（仅明确 `true` 显示，未知/不支持隐藏），调用 `open-session`，`session-id` = 设备 `userId`，`session-type` = 1。成功后发送 `close-page` 关闭 WebView；「当前 App 版本不支持发起聊天，请升级 App」提示保留为点击兜底。
- 返回键 44×44，`left: 28`（与全站一致，见「全局」）。

### 联系人管理

- 入口卡两行，入口行高 **60**；「已加入」标题在卡内 **8px** 内边距处；空卡**填满视口**。
- 行 = 头像 + 昵称 + 箭头，按**拼音排序**（`localeCompare('zh-Hans-CN')`）。

### 从通讯录添加 / 按条件查找添加

- 搜索框高 **48**，行高 **64**，行内只有名称 + 勾选；已添加行标「已添加」并禁用。
- 申请理由**可编辑**，默认文案每次打开对话框重置。

### 紧急联系人

- 顺序：提示（配额与剩余 SOS 次数为**红字**）→ 添加卡（微喇联系人 / 电话联系人）→ 已加入卡。
- 添加微喇联系人只列**设备联系人**（`friend-get-all`）：接口对非设备好友返回 `300 不是好友`；设备没有联系人时显示「暂无可添加的好友。」并提示先去联系人管理邀请。
- 加电话页 = 方形插图占位 + 两个圆角输入 + 灰字提示 + 全宽保存。

### 能力显隐（原生对照，2026-11-13）

- 原生决定菜单显隐靠的是 socket 设备配置（`location_support`、`reminder_support`、`emergency_forbid` 等），不是 `/v2` 接口；可行性文档 A2 记录了把这些字段加进 `device-get-detail` 的需求，后端未交付前 H5 只能按现有 HTTP 字段猜。
- 实测两台设备（同一 App 与同一 H5 账号对照）：ZX05 的 `device-get-detail` 给出 `location_support: false`、`reminder_support: false`，原生详情页隐藏位置与紧急联系人入口；CF03（疯狂星期五 账号）的 HTTP 字段是 `location_support: true`，但原生详情页同样隐藏三个位置入口——HTTP 的 `location_support` 与原生判断并不一致。
- 位置页对能力缺失的处理是**容错**而不是猜入口：`track-get-mode` 失败不影响地图、围栏与设备实时位置，仅不出底部警告。
- `emergency_support` 已下发，但 2026-11-13 实测两台设备都返回 `true`（包括不能配 SOS 的 ZX05），因此紧急联系人仍以双零配额兜底。

### 位置 / 围栏

- 位置页右侧竖排工具为**位置 / 围栏 / 设置**（位置刷新一次实时位置并聚焦设备，没有位置时 toast 暂无设备位置；围栏无围栏时叫添加围栏、有围栏时叫修改围栏），实时位置 pill **顶部居中**（`max-w: calc(100% - 8rem)`，与围栏按钮留 62px 间隙 @375 / 34px @320），低频警告在底部；设备位置来自 `loc-get-realtime-location`，每 10 秒轮询，路由未上线或调用失败时回退到当天轨迹最后一点，两者都失败才缺设备点，地图和围栏始终可用。
- 无围栏时先弹**添加围栏确认弹窗**，已有围栏直接进编辑器。
- 围栏编辑器：顶部 **− / 200 米 / 滑杆 / 1000 米 / +**（步长 50，夹取 200–1000，默认 300）；「围栏中心」显示**逆地理地址**；底部**全宽保存**；已有围栏才有**删除围栏**。

### 轨迹

- 进入即弹日历（今天预选、**未来日期禁选**），确认后才出现右上 `M/d` 徽标。
- 空日提示是**底部 toast**（约 2.6 秒自动消失），不是常驻浮层；**跳点过滤**按 100 m/s 双跳判定丢弃 GPS 尖刺。

### 轨迹上报设置

- 单卡四行（关闭 / 低频 / 中频 / 高频），右侧 radio，选中即写 `track-set-mode`。

### 提醒

- 编辑页行序：**重复 → 内容 → 时长 → 次数 → 间隔**；列表字号 **24 / 16 / 14**（时间 / 内容 / 重复）。
- 内容为空点「确定」弹**两按钮**对话框（去编辑 / 取消），不静默保存。
- 支持**自定义星期**；后端 `repeated_type=3` 的**每月**档保留不丢。

### 充值续费

- 设备列表：header 右上角「待续费设备」进入待续费列表，无论当前是否有待续费设备都显示。
- 详情页：`sim_card` 存在时渲染卡 ICCID / 卡到期时间 / 「流量卡充值记录」入口；`recharge=true` 时加红字「需充值」；不再有「待续费设备」入口。
- 待续费设备：`simcard-get-all-need-renew` 列表（型号 / 设备号 / ICCID / 到期），每条有「续费」按钮；点击后单卡建单 → 确认 → 支付。没有多选、全选或批量建单。
- 建单：`simcard-create-renew-order` 一卡一单，金额按分转元展示；每次「缴费充值」或「续费」都新建订单。
- 支付：建单后走 `/v2/pay/create-wechat-app-order` → `wechat-app-prepay` → `pay-wechat-trade-success`；桥等待 120 秒；5.0.6 不支持时提示升级。Android 旧 WebView 缺 `Object.hasOwn`，由 `apps/website/src/polyfills.ts` 补齐。
- 充值记录：`simcard-get-all-renew-order`，行 = 订单号 / 金额 / 状态 / 时间。
- **未闭环**：真实微信支付成功路径尚未验证；调试卡 `wl301010105341` 返回 42012，测试卡 `wl301010386256` 可建单。iOS 取消支付不回包，页面走 120 秒超时；支付中弹窗有关闭按钮。

### 全局

- 对话框统一「提示 / 确定 / 取消」文案与同一套按钮尺寸。
- 返回键位置统一在 `PageHeader`：44×44，`left: 28`；tab 根页不渲染。
- 头部右侧不再有语言切换 pill；`PageHeader` 右侧是页面自填的 `action` slot（轨迹页放日期选择，提醒编辑页放「确定」）。

## 未完成（按阻塞方分类）

### A 等后端

| 缺口 | 缺什么 | 阻塞在谁 |
| --- | --- | --- |
| 解绑仅管理员可见 | `device-get-detail` 无 `administrator` 字段，红字行对所有账号渲染 | 后端补字段 |
| 激活时间到秒 | `active_at` 只有日期，原生显示到秒 | 后端补时间部分 |

### B 等原生桥

| 缺口 | 缺什么 | 阻塞在谁 |
| --- | --- | --- |
| 发起聊天 CTA | H5 已按 `open-session` flag 门控：仅探测明确 `true` 显示，未知/不支持隐藏；升级提示保留为兜底 | 原生实现 `open-session`（Android / iOS），使探测可答 `true` |
| PTT 浮钮 | 设备 tab 无 PTT | App 级原生化，WebView 内不做 |
| 底部 tab | WebView 内无底栏 | 同上 |
| 添加智能/蓝牙设备入口 | 「添加智能设备」三段卡缺失 | 原生域，不做 |
| iOS 5.0.6 网页内支付 | 5.0.6 的桥不注册 `wechat-app-prepay`，H5 显示升级提示；1.0.0 已支持 | 原生版本 |

### C 等产品决定

- **A–Z 索引**：需拼音分组数据；当前只有拼音排序，无索引栏。
- **共享按钮**：原生地图上有一个无桥实现的共享按钮，H5 未做。

### D 数据限制

- 真机账号只有 **CF02S**（无位置/提醒能力），H5 debug 账号只有 **1848581 / OP02**：菜单行数、共享开关、解绑行的两侧对比受账号限制，不能当样式差异。
- `manager-get-all-device` 与 `device-get-detail` 都返回 `sim_card`；详情页 ICCID / 到期时间 / 充值记录入口正常渲染。旧测试卡 `recharge=false`，新测试卡 `recharge=true`；「待续费设备」入口在设备列表 header，与单卡 recharge 无关。
- 真实支付成功路径尚未验证：旧测试卡 `wl301010105341` 返回 42012；新测试卡 `wl301010386256` 可建单但未完成支付；iOS 取消不回包，走 120 秒超时。

## 自测（5 条以内，细节见 `docs/device-management-verification.md`）

1. 真机侧用 AndroMeld MCP：`phone_connect` → 设备 tab → 设备行 → 详情 / 联系人管理，逐屏读元素树（frame ÷ 1.9216 = CSS px）。
2. H5 侧按 verify skill 的 DevServer 流程：`cd apps/website && vp dev --port 3021`，再用 ego-browser 打开对应 hash 路由，375×812 截图。
3. 用 `.tmp/vois-webview-debug/events.jsonl` 的 `errcode` 判定（不是 HTTP 200）。
4. 写操作（解绑 / 围栏 / 上报频率）只在可牺牲的测试设备上做，验完恢复原状。
5. 手机自身定位与真实权限弹窗只有真机 WebView（App 5.0.8+）能验，DevServer 只有调试桩。

## 证据位置

- `.tmp/native-ui/`：`comparison-report.md`（逐项 ref 与实测数值）及 `round2-*` / `round3-*` 截图；gitignored，仅机器本地。
- `/tmp/vois-native-ref/`：录屏帧（`frames/`）、裁图（`crops/`）与判定（`uiux-verdict.md`、`uiux-verdict2.md`）；机器本地。

## 文档索引

| 文档 | 性质 |
| --- | --- |
| `docs/device-management-status.md`（本文） | **现状**：已完成 / 未完成 / 阻塞方 |
| `docs/uiux-alignment-plan.md` | 历史：2026-10-20 第一轮逐屏差异清单 |
| `docs/device-management-feasibility.md` | 历史：动手前的可行性判断 |
| `docs/device-management-verification.md` | 首轮验证记录与自测细节 |
| `docs/api/device-management.md` | 接口需求：当前待办与文档问题 |
| `.pi/skills/verify-vois-webview/features/device-*.md` | 验证步骤（对着当前实现） |
