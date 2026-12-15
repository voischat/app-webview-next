# 生产环境 Webview 审计（2026-12-15）

> 2026-12-15，分支 `prod-webview-issue-audit`。本文是**生产环境 WebView 的首轮审计记录**：真机 Xiaomi MI 8（Android 10，系统 WebView **Chrome 83**）+ 生产正式包 **VoiChat 5.1.0**（非 debuggable），入口为 App 的 **设备 → 已绑定设备**。被测对象是线上部署包 `https://api.voischat.cn/vois-app-webview-next/`（生产基址，hash 路由）。所有写操作（解绑/续费/提醒/SOS/举报提交/共享位置开关）一律未执行，只做请求级与渲染级观察。截图与 capture 在 `apps/website/.tmp/verify/compat/device/android/prod-audit-2026-12/`（gitignored，机器本地）。决策日志见 `.audit/prod-webview-audit-2026-12.tsv`。

## 结论速览

| 类别 | 结论 |
| --- | --- |
| 生产部署 | **VERIFIED（24 项字节级 + 其余清单级）**：线上 = release v0.12.29，24 个 index 引用资产 SHA-256 逐一比对一致；其余 197 个 lazy chunk（manifest 计数：92 modern + 105 legacy）按 Content-Length + Last-Modified 秒级一致，属清单级核对、未存逐字节工件（比对工作区在仓库根 `.tmp/prod-fingerprint/`，不在 `apps/website/.tmp` 下）；`/__debug/client.js` 未被任何已部署文件引用 |
| 旅程 | 设备列表/详情/位置/轨迹/群组/联系人/SOS/提醒/充值记录/待续费/帮助/反馈表单/举报表单/互译设置全部在生产渲染成功，接口全 `errcode 0` |
| 最重要的问题 | ① 正式包暴露 WebView 远程调试 + bridge 回复（含 access-token）进 console；② Chrome < 105 双包加载；③ hashed 资产无 Cache-Control、无压缩 |
| 性能 | 入口点击 → 列表渲染：两轮热测 1003/1047/1053 ms 与 999/1236/1255 ms（各 n=3，落盘 `timing-warm-entry.txt`，首轮在会话日志无工件），冷 1838 ms（n=1）；限制项是 H5 启动，不是原生容器（热态 Displayed 89–101 ms，冷态见 +226/+270 ms）也不是热路径 API（18–51 ms，服务端冷突发 504–514 ms） |

## 环境与取证方法

- 设备：Xiaomi MI 8，Android 10，USB 连接，系统 WebView `83.0.4103.101`。之前的设备矩阵只有 Mate 20 Pro（Huawei WebView 92），Chrome 83 是新数据点。
- App：`com.voistech.chat` 5.1.0，`pkgFlags` 无 `DEBUGGABLE`（正式包）。
- 关键发现（取证能力）：**正式包同样暴露 `webview_devtools_remote_<pid>` socket**。runbook 此前断言"远程调试跟随 BuildConfig.DEBUG"被证伪。由此本次审计用 CDP 直连生产 WebView 做网络/console 取证，工具为新脚本 `.agents/skills/verify-vois-compat/scripts/prod-webview-capture.mjs`（Network/Runtime/Log 域，落 jsonl；诊断输出走 stderr，URL 一律剥 query——web-debug 类入口的 URL 才带 token，本次生产入口仅带 `cbts`）。
- 入口实测：原生设备 tab 的 **已绑定设备** 直接打开 `https://api.voischat.cn/vois-app-webview-next/?cbts=<ts>#/devices`（URL 无 token，token 走 `get-page-params` 桥握手）。该入口在 `docs/native/android/v5.0.4+504/entry-points.md` 的 8 个入口里没有记录，属于新入口（5.1.0 新增）；URL 契约已记录在本文，正式入口文档的更新归 native 文档 lane。

## 发现清单（附复现路径）

### A1 · 正式包开启 WebView 远程调试，bridge 回复带 access-token 进 console（native 侧）

- **现象**：`adb shell cat /proc/net/unix | grep webview_devtools_remote` 在正式包上能找到 socket（pid 7864）。CDP 附着后 `Runtime.consoleAPICalled` 收到形如 `{"responseData":"{\"type\":\"get-page-params\",...,\"data\":{\"access-token\":\"…\"}}","responseId":"cb_N_…"}` 的日志——token 明文。
- **归因**：该日志不在 H5 bundle 里（`.tmp/prod-fingerprint/` 下载的全部 prod chunk 与仓库源码 `rg responseData` 均无命中），也不进 logcat（grep 0 命中）——发射方是 **native 侧**（bridge dispatch 注入的 console 输出）。修复在 native 仓库。
- **复现**（4 步，任何 USB 授权过的机器）：
  1. `adb shell cat /proc/net/unix | grep webview_devtools_remote`
  2. `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>`
  3. `curl -s http://127.0.0.1:9222/json/version`（确认附着）
  4. 任一 DevTools 客户端开 `Runtime` 域，等一次页面加载，console 即出现含 `access-token` 的 bridge 回复。
- **影响**：物理接触 + USB 调试授权即可读用户会话 token。测试机上无妨，用户手机上是攻击面。
- **建议**：native 侧 `setWebContentsDebuggingEnabled(BuildConfig.DEBUG)`（如果 5.1.0 是无条件开启）并移除 bridge 回复的 console 打印或按 DEBUG 门控。

### B1 · 发起聊天 CTA 在生产隐藏（已知协议缺失的生产面确认）

- **现象**：设备详情页没有 发起聊天 footer。`featureSupported('open-session')` 为 unknown：生产没有调试模拟层，native 5.1.0 对 `get-feature-support` 回 `errcode -1`（2026-12-14 已在 Mate 20 Pro 冷启动轮证实协议缺失）。
- **生产含义**：**5.1.0 用户从设备详情无法发起聊天**——这是真实用户当前看到的行为，不再是"模拟层的声称"。
- **复现**：设备 tab → 已绑定设备 → 点设备行 → 详情页无 footer 按钮。
- **建议**：native 补 `open-session` 协议（5.1.x 线）；H5 侧行为正确（unknown → 隐藏），无需改。

### B2 · `device-get-detail` 缺 `sim_card`：详情页无缴费入口、待续费列表为空（后端数据缺口，生产复验）

- **现象**：该 CF03 的充值记录页有多笔 ¥29.00 订单（含 ICCID `8986…0874（中段略）`，支付状态 未支付），但 `device-get-detail` 响应 15 个字段里**没有 `sim_card`** → 详情页按契约隐藏 卡ICCID/卡到期/卡片状态/缴费充值；`待续费设备` 页显示 暂无可续费的设备。
- **溯源**：`docs/device-management-verification.md`（2026-10-20）已记录"`sim_card` 已在真实响应里缺失"。本次在生产 v0.12.29 + 5.1.0 复验：**仍然缺失**。H5 契约执行正确（"响应带 sim_card 才渲染"），缺口在后端数据。
- **同源不一致（DeepSeek 复核补充）**：`device-get-detail` 对本机答 `location_support/reminder_support/emergency_support: true`，而 `manager-get-all-device` 对同一设备在全部 capture 里答三者 `false`——两个接口的支撑位标志互相矛盾（列表 UI 不读这些标志所以用户无感，但属后端数据一致性问题）。
- **复现**：设备详情看型号行右侧（无 缴费充值）；打开 流量卡充值记录（有订单含 ICCID）；打开 待续费设备（空态）。三者对照即矛盾。
- **建议**：后端补 `device-get-detail` 的 `sim_card` 装配（或确认该机型是否应视为有卡）。

### B3 · 详情页一次回弹，与测试工具注入的输入同期（降级为工具干扰嫌疑）

- **现象**：11:42:19 点设备行，11:42:20 `device-get-detail`/`emergency-contact-get` 全部 `errcode 0`，11:42:21.4 `manager-get-all-device`（列表重挂载）——详情页打开 ~1.4 s 后回到列表。
- **DeepSeek 复核改写 + 当日现场验证（13:0x–13:2x）**：logcat 里该窗口确有 `InputDispatcher: Asynchronous input event injection succeeded` 两对（换算主机钟差 1.255–1.834 s）——弹回瞬间存在输入注入是实证；但注入对的时刻落在当时工具批次结束**之后**（截图 21.0 s 落盘，注入对 ~21.3 s / ~23.1 s），套不进任何一条工具命令。现场验证：6 次日历箭头 `--settle` 按压 + 5 次事发同形态（ref `press --settle` 开详情）**全部单发、无一弹回**——"`press --settle` 双发"机制未获复现。当日午后 logd 的 chatty 折叠不再吐出原始注入行，直接复核需重启设备（未做）。
- **状态**：open。事实清单：弹回发生过一次；同窗确有来路不明的输入注入；工具双发未复现、也不能彻底排除（上午的注入行是真数据，来源只是没定位到）；H5/native 均无自动回退代码路径。若再遇见，先抓同一秒的注入日志。
- **遗留**：日志渠道对注入事件的可见性不稳定（上午能记、下午被 chatty 折叠），测试流程值得一条"长驻 logcat 捕获贯穿整轮"的实践（本次审计就是这么做的，事发证据才留得下来）。

### B4 · 轨迹页日期面板不拦截 Android BACK

- **现象**：`#/devices/<id>/track` 打开时 选择日期 面板自动展开；按 Android BACK **整个页面退回详情**，面板不关闭；点遮罩可关。
- **root cause（源码级）**：该面板是 `src/components/device/TrackCalendarModal.vue`，直接用 `@ui-sdk/vue/dialog` 的 `Dialog`（非 BaseModal），同样没有任何 `pushState`/`popstate` 处理——不占历史栈，硬件 BACK 直接作用在路由上。`BaseModal`（位置页围栏弹窗、提醒表单弹窗、解绑确认等）也一样没有 history 处理，**两类弹层同风险**；只修 BaseModal 修不到轨迹面板。
- **复现**：详情 → 轨迹记录 →（面板自动开，`24-track-sheet-open.png`）→ 按 BACK → 落在 设备详情（`09-prod-track.png` 拍到的正是 BACK 后的落地页）→ 重进点遮罩可关（`10-prod-track-map.png`）。
- **空态措辞修正**：地图视图无空态提示（minor）；但 轨迹点 列表有 暂无轨迹记录（`26-track-points-list.png`）。
- **日历"标绿"误读撤回（2026-12-15 下午复核）**：`TrackCalendarModal.vue` 源码里没有任何"有数据日"标记逻辑——唯一的绿色是**当前选中日期**的 `data-selected` 径向渐变（干净截图 `27-track-sheet-clean.png`：仅 15 日/今天为绿，过去日期可选、未来日期置灰）。此前"日历把 12/7 标绿=有数据日"是遮罩下的截图误读；12/7 变绿只因为当时被选中，其 0 轨迹点属正常。**不存在日历标记与点位数据的后端不一致，撤回该条。**
- **建议**：弹层打开时 `history.pushState` + `popstate` 关闭（或拦截 `onBackPressed` 的 bridge 协议），TrackCalendarModal 与 BaseModal 两条路都要改。
- **决定（2026-12-15，产品）**：**不拦截，本条按"建议"路线关闭**。弹层只通过 X / 点遮罩关闭；返回键唯一职责 = 关闭当前页 / 退出 webview。PR #96 已合入的 `useModalHistory`（弹层占历史栈、关闭后补发 back）随 PR #100 整体移除。技术背景：占用条目会把 `history.state` 变成非 router 形状（`usePageBack` 深度算成 0，页面返回箭头误发 `close-page`）；关闭后补发的 back 与用户同瞬间返回键存在毫秒级竞态（main CI 的 `useModalHistory` flake 即此），而 Chrome 70 底线上"进行中的遍历"不可观测（Navigation API 需 102+）——不占历史栈才是给定约束下的 KISS 终点。
- **另观测一次（native）**：轨迹页重进时弹出原生权限预检框（需要权限/位置信息，`24-track-sheet-open.png` 上层可见），而此前 `get-permissions` 桥已答 `location: true`——出现条件未定位（疑与蓝牙辅助定位申请相关），native 侧观测项。

### B5 · 每次页面加载 get-page-params 握手 3 次（access-token 请求 2 次）

- **现象**：一次加载的 console 依次出现 `cb_1`（access-token）、`cb_2`（theme/lang）、`cb_3`（access-token）——token 被请求两次。
- **复现**：任一生产页面加载，CDP Runtime 域看 console。
- **建议**：H5 侧合并首次 boot 的 `get-page-params` 请求（token 拉取与页面参数读取共享一次调用）。
- **决定（2026-12-15，KISS）**：评估后放弃。实测三次调用间隔 4/14ms、桥内同步零网络成本，总代价 <20ms/冷加载；修复 PR #97（约 200 行 bridge 核心时序逻辑 + 320 行测试）不合并、已关闭。3 次桥调用是可接受现状。

### C1 · Chrome < 105 全量双包加载（modern + legacy 都被请求）

- **现象**：Chrome 83 上 index 的 modern 入口先加载，随后三条 `import.meta.resolve not supported` 异常触发 `@vitejs/plugin-legacy` 回退，console 出现 `vite: loading legacy chunks…` 警告，**legacy 全套 chunk（polyfills-legacy/index-legacy/…）再加载一遍**。`import.meta.resolve` 到 Chrome 105 才可用 → **modern 包实际只服务 Chrome ≥ 105**，存量 WebView 用户每次冷启动都拉双份。
- **量级**：index 引用的 24 个资源共 903,794 B（未压缩），其中 modern 608,633 B + legacy 295,161 B 双份叠加（lazy chunk 另算，113 modern + 107 legacy 双套部署）。
- **复现**：`node .agents/skills/verify-vois-compat/scripts/repro-legacy-fallback.mjs --milestone 83 --seconds 30 --url 'https://api.voischat.cn/vois-app-webview-next/'`（提交的脚本，sweep 缓存里有 Chromium 83）。**桌面复现 VERIFIED**：modern 20 + legacy 24 双份请求、3 条 `import.meta.resolve` 异常、legacy 警告出现，与真机一致。真机证据在 `capture-reload-devices.jsonl`（3 条异常 + 警告 + legacy 请求序列）。
- **建议**：把 legacy 回退条件从 `import.meta.resolve` 换成更早可用的探测（如 `globalThis` 特性或构建期已知引擎矩阵），或在构建侧评估把 modern 目标降到存量引擎可跑、砍掉 legacy 套装——需要一次 build 配置评审，不在本 lane 改。

### C2 · `/assets/*` 无 Cache-Control、无 gzip/br（2026-12-03 发现，本次复验仍在）

- **现象**：`index.html` 有 `Cache-Control: no-cache`（304 协商正常，实测 81 ms），但全部 hashed chunk **无 Cache-Control、无 Content-Encoding/Vary（nginx ETag 存在，`.tmp/prod-fingerprint/prod/hdr/` 可查），且不压缩**（响应无 Content-Encoding；请求头未存档，客户端是否带 Accept-Encoding 不在此断言）。浏览器靠 Last-Modified/ETag 启发式缓存（capture 里 `fromDiskCache: true`，3–33 ms）。
- **建议**：服务端给 `/assets/*` 加 `Cache-Control: public, max-age=31536000, immutable` + gzip/br。内容寻址文件名天然安全。属部署/网关配置，不动仓库代码。

### C3 · `preload-helper` chunk 75 KB，且被 modulepreload

- **现象**：`preload-helper-CeN1V9X-.js` 75,232 B，远超 Vite 预加载助手的常规 ~1 KB，且在每次冷启动被 modulepreload。与 release zip 逐字节一致 → 是本仓库构建产物，不是部署问题。
- **建议**：单独审一次这个 chunk 的构成（怀疑依赖被并进了 helper），本 lane 只记录。

### C4 · 入口性能基线（生产，本机）

| 度量 | 数值 | 方法 / 说明 |
| --- | --- | --- |
| 入口点击 → 已连接设备 可见（热） | 第一轮 1003/1047/1053 ms（中位 1047，会话日志无落盘工件）；第二轮 999/1236/1255 ms（中位 1236，落盘 `timing-warm-entry.txt`） | agent-device `wait text` 轮询包住点按；HTTP 缓存为热（当天已访问） |
| 同口径（冷 webview 进程） | 1838 ms（n=1） | force-stop 后整链路；n=1，注明 |
| VoisWebActivity Displayed | logcat 共 11 次：热态 +89/+92/+96/+98/+100/+101/+92 ms，冷态 +226/+270 ms 也出现 | 原生容器创建热态不是限制项；冷态贡献一小部分 |
| `manager-get-all-device` | 18–51 ms（多次，热） | CDP Network 时间戳 |
| 服务端冷突发 | `device-get-detail`/`track-get`/`geofence-get` 504–514 ms 一过性出现 | 同上 |
| index.html 304 | 81 ms | capture |

限制项分析：热态 Displayed ~90–100 ms + 热 API 18–51 ms 排除原生容器与网络 → ~1 s 花在 H5 boot（HTML 协商 + chunk 加载 + Vue 挂载）。冷启动多出的 ~0.8 s 与引擎冷启动一致（容器 Displayed 冷态 +226/+270 ms 只占其中小头）。未测真冷 HTTP 缓存（需清 WebView 存储＝销毁登录态，红线不做）。

### C5 · 位置页轮询与重复拉取（minor）

`loc-get-realtime-location` 每 ~10 s 轮询，而 bridge `start-location` 的 interval 是 5000 ms；从子页返回详情时 `device-get-detail` 每次重拉（`get-all-reminder` 亦然）。非 bug，列为优化候选。

### C6 · ERR_ABORTED 随导航成批出现（benign，未逐条归因）

每轮 capture 里 `net::ERR_ABORTED` 与导航同步成批出现（j4：68 failures / 89 requests；j5：9/12），所有 UI 均以正确数据渲染，无用户可见失败。模式与 legacy 回退的 preload 中止一致；建议后续专门一轮把来源逐条归因（preload-helper 的 abort 或 modulepreload 竞争），本 lane 记录不展开。

### D · 测试流程问题（本次审计顺带修掉的 / 需要修的）

| 项 | 状态 |
| --- | --- |
| runbook"远程调试跟随 BuildConfig.DEBUG"被证伪 | 本次已改：`verify-vois-compat/SKILL.md` Android 节 + `eval-android.mjs` 头注释 + 新工具 `prod-webview-capture.mjs` |
| 生产环境此前没有网络/console 取证通道 | 已补：`prod-webview-capture.mjs`（CDP 域捕获，URL 写入前剥 query；诊断输出走 stderr） |
| 屏幕 sleep 让 a11y 快照静默失效 + webview activity 被关 | 台架用 `svc power stayon usb` 缓解（审计结束已还原）；已写入 runbook 注意事项（`verify-vois-compat/SKILL.md` Android 节） |
| agent-device 的 webview a11y bounds 在滚动后过期，误点（充值记录案例：ref/text 选择器都指向陈旧坐标 (540,237)） | 替代路径：CDP `getBoundingClientRect` × `devicePixelRatio`（实测 2.75）换算物理坐标点击；已写入 runbook 注意事项（同上） |
| rea 的 browser provider 不能解析 Android WebView 的 CDP 响应（`invalid_endpoint_response`） | 上游工具缺口；用仓库内脚本替代，决策日志补记一行 |

### 旅程 × 生产验证状态

| 旅程（features map） | 生产结果 | 证据 |
| --- | --- | --- |
| device-list | ✓ 重载 capture：1 行，与响应一致 | capture-reload-devices.jsonl, 02/03 png |
| device-detail | ✓ 身份卡字段逐一吻合；CTA 隐藏（B1；`get-feature-support -1` 证据在 capture-j2-rounds.jsonl console cb_4） | capture-j2-device-detail.jsonl + capture-j2-rounds.jsonl, 23 png |
| device-location | ✓ AMap 瓦片 + `[map] webgl true` + native 定位 errcode 0 gcj02；围栏只读 `geofence-get []` | capture-j3, 07 png |
| device-location/track | ✓ 渲染 + `track-get`；当日无轨迹（地图视图无空态提示，轨迹点列表有 暂无轨迹记录；日历无数据日标记，选中历史日期得 0 点属正常） | capture-j4-subpages.jsonl, 09/10/24/26/27 png |
| device-location/track-setting | ✓ 四档单选，高频选中（与 `track-get-mode: 3` 一致） | 08 png |
| device-groups | ✓ 暂无群组 空态 | capture-j4-subpages.jsonl,11 png |
| device-contacts | ✓ 添加入口两枚渲染 | capture-j4-subpages.jsonl,12 png |
| device-contacts/SOS | ✓ 配额 3/2/5 与响应逐字段一致 | capture-j2, 13 png |
| device-reminders | ✓ 暂无提醒 + 新建表单默认值（只响一次/3次/5分钟） | capture-j4-subpages.jsonl,14/15 png |
| device-recharge/records | ✓ 订单字段齐全（对照 B2 矛盾） | capture-j5, 16 png |
| device-recharge/renewal | ✓ 暂无可续费 空态（对照 B2 矛盾） | capture-j5, 17 png |
| translation-settings（互译设置） | ✓ 原生好友资料 → H5，语言对渲染 | 22 png |
| help-and-feedback | ✓ 帮助索引 + 反馈表单（0/60 计数；未提交） | 19/20 png |
| report（举报用户） | ✓ 原生成员资料 举报 → H5 表单渲染（未提交） | 21 png |
| account-switching | — 未达：生产入口不经过 H5 首页，账户列表无生产路径 | 记录为入口缺口 |
| bluetooth-activation | — 需扫码，无扫码源，跳过 | 记录为 skip |

## 后续 lane 建议（本 PR 不含代码修复）

1. native：`get-feature-support`/`open-session` 协议补齐（解锁 B1）；bridge 回复 console 打印按 DEBUG 门控 + 评估关闭正式包远程调试（A1）。
2. 后端：`device-get-detail` 补 `sim_card`（B2）。
3. 部署：`/assets/*` 加 immutable Cache-Control + gzip/br（C2，成本最低收益最大）。
4. H5：弹层 history 感知（B4）；合并 boot 握手（B5）；C1 双包策略做一次 build 评审；C3 preload-helper 体检。
5. 观测：B3 偶发弹回进 diag 监控；C6 ERR_ABORTED 归因一轮。

## 外部移交清单（2026-12-15 整理）

### 移交 native（VoiChat App 团队）

| # | 级别 | 事项 | 建议 |
| --- | --- | --- | --- |
| N1 | 高 | 正式包（5.1.0，非 DEBUGGABLE）暴露 `webview_devtools_remote`，且 bridge 回复（含 access-token）打进页面 console，USB+adb 即可读取会话凭证（A1） | `setWebContentsDebuggingEnabled` 按 `BuildConfig.DEBUG` 门控；bridge 回复的 console 打印移除或 DEBUG 门控 |
| N2 | 高·用户可感 | 5.1.0（本机实测）与 5.1.1（2026-12-14 真机）均无 `get-feature-support`/`open-session` 协议 → 线上设备详情页"发起聊天"按钮恒隐藏（H5 按 unknown→隐藏是契约行为，无需 H5 改）（B1） | 5.1.x 线补协议；补齐后按钮自动出现 |
| N3 | 中 | 轨迹页重进弹"位置信息权限"原生预检框，而 H5 经 `get-permissions` 桥已答 `location: true`；触发条件未定位（疑蓝牙辅助定位申请），同日两次观测（B4 附注） | 排查该预检框的触发链 |
| N4 | 低·文档 | 5.1.0 新增"设备 → 已绑定设备"入口直接打开线上 H5：`https://api.voischat.cn/vois-app-webview-next/?cbts=<ts>#/devices`（URL 无 token，token 走 `get-page-params` 桥） | 补入官方入口清单（v5.0.4 入口文档的 8 入口里没有它） |
| N5 | 低·遗留核对 | 5.0.4 反编译记录 `SUB_HARDWARE_GROUP_SETTING_URL` 指向 `/devices/groups`，H5 仓库从无该路由（群组页实际在 `/devices/[id]/groups`）。2026-12-15 实查：当前 H5 main 无该路由亦无重定向 | 确认 5.1.0 该 URL 现值与调用点；若重定向做在原生侧或旧 H5 仓库，请指认位置 |
| N6 | 低·iOS（如适用） | 5.0.6 iOS 桥缺 `get-permissions`/`get-location`/`write-clipboard`（2026-12 记录，iOS 设备现缺无法复测） | 新版 iOS 包核对同协议族覆盖 |

### 移交 backend（api.voischat.cn 团队）

| # | 级别 | 事项 | 建议 |
| --- | --- | --- | --- |
| B-1 | 中 | 同一设备 `manager-get-all-device` 答 `location/reminder/emergency_support: false`，`device-get-detail` 答全 `true`（2026-12-15 DevServer 复现 + 生产真机 7 个 capture 一致；列表 UI 不读标志故用户无感） | **后端已在修（2026-12-15 反馈），修完待复测** |
| B-2 | 中 | `device-get-detail` 无 `sim_card`：该 CF03 有充值订单（ICCID、¥29 未支付）却查无卡 → 详情页无缴费充值入口、待续费列表恒空；2026-10-20 首记，2026-12-15 生产复验仍在（B2） | 补 `sim_card` 装配或确认该机型卡状态 |
| ~~B-3~~ | ~~低~~ | **撤回**：日历"标绿"是选中态样式（`data-selected`），无数据日标记；12/7 的 0 轨迹点属正常。源码 + 干净截图证实 | 无 |
| ~~B-4~~ | ~~确认项~~ | **过时**：两个 404 接口是 2026-11-28 旧构建所测；现役代码已迁移到 `/v2/subuser/emergency-contact-*` 系列（2026-12-15 全部 200 实测），`/v2/device/contacts`/`emergency-contacts` 在当前源码零调用 | 无需确认；后端可择期正式弃用旧路径 |
| B-5 | 部署侧（若归后端/运维） | `/vois-app-webview-next/assets/*` 无 Cache-Control（内容寻址文件名可 `immutable, max-age=31536000`）且无 gzip/br；index.html 的 no-cache 正常（C2，2026-12-03 首记、12-15 复验仍在） | 网关加缓存头 + 压缩 |

### 不移交（本仓库内部处理）

B4 弹层 BACK（fix 车道）、B5 握手合并（fix 车道）、C1 双包 + C3 preload-helper（fix 车道）、C5 轮询、C6 ERR_ABORTED 归因、B3 来源不明单次弹回（open 观测项，暂无归属团队）。

## 修复 lane 落地（2026-12-15）

- ~~B4 弹层 BACK~~：**产品决定不拦截（2026-12-15）** — 返回键只管页面级导航；PR #96 已合入的 useModalHistory 及 BaseModal / TrackCalendarModal 双接线随 PR #100 移除，理由见 B4 节。
- ~~B5 握手合并~~：**评估后放弃（KISS）** — PR #97 已关闭不合并，理由见 B5 节。
- C1+C3 双包治理：PR #98 `fix/legacy-double-load`（`vois-legacy-probe-floor` 插件把 legacy 探针从 chrome 105 门槛改到 70 地板；Chromium 83/70 复现脚本 modern-only，64 地板仍走 legacy 完好；顺带修了 debug-client-bridge.js 的 optional catch 绑定破坏 64 sweep 的既有问题；preload-helper 75KB 查明是 Rolldown 把 Vue runtime-core 并进了共享块，命名误导非配置错误）
