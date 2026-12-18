---
description: '设备聊天页 lane（W2）的 SDK 依赖、账户、麦克风、音频栈证据结论与消费面。'
---

# 设备聊天页 headless parts 消费决策（Lane W2）

行为层来自 `@vois/weila-sdk-ui@0.2.0` 的 `./parts`（headless composables），视觉由本仓库自建。本文记录三个前置问题的证据结论与落地决策，行为契约见 work 仓库 main 的 `packages/ui/docs/headless-parts.md`（本仓库不复制其内容）。

## 依赖

- `@vois/weila-sdk-ui@0.2.0` + `@vois/weila-sdk-core@2.0.1`（sdk-ui 0.2.0 的 peer 声明即 `^2.0.1`，work 仓库 main 的 core 版本一致）。
- **发布产物错位**：sdk-ui 0.2.0 的 parts chunk `import { dbEnum } from '@vois/weila-sdk-core'`，但 core 2.0.1（早于 sdk-ui 0.2.0 发布的最新 release）没有这个导出，`./parts` 运行时即崩。本仓库以 `patches/@vois__weila-sdk-ui@0.2.0.patch` 兜住（去掉该 import，唯一调用点内联为等值比较）；work 侧出一个含 `dbEnum` 的 core release 后应删掉 patch。这是 work 侧小 lane 的第二个候选。
- 两个 tarball 以 GitHub Release 资产 URL 进 `pnpm-workspace.yaml` catalog，release 资产不可变、可复现；npm 不是发布渠道。
- `./parts` 只依赖 vue 与 core 的类型面，不引样式与 `@ui-sdk`，与 0.1.0-beta.13 双 core 隔离（契约"决策"节）。
- core 自带依赖 protobufjs / dexie / xstate / ali-oss / crypto-js 等，走常规安装。
- `./i18n` 导出 `translateWeilaUi` / `provideWeilaUiI18n`，`describeSession` 的 `t` 直接接它，不在本仓库复制标签。
- 运行时资源：core 需要显式 `setConfigData` 指向 `opuslibs.wasm` 与 4 个 ring wav（已从 tarball `dist/assets` 拷入 `apps/website/public/`），否则音频初始化在所有引擎上失败；dev 还需 `vite.config.ts` 的 `/voischat` WebSocket 代理（server + preview）。

## 问题 1：账户体系（结论 + 未决产品决策）

证据：

- SDK 登录面只有 `weila_login(account, password, countryCode, { md5? })`（core `weila_login_module.d.ts` 的 `loginReq`），没有 token SSO 或 token 换登录。
- 设备 webview 从 native 拿到的身份是 `access-token`（HTTP /v2 的 cbts）与 `login-id`（userId），bridge 契约明确"原生继续负责登录会话与 token 刷新"，密码不过桥（`bridge-token-redesign.md`）。
- 两种网关不同源：HTTP /v2 只接受 TCP 网关登录签发的 token；SDK 聊天走 WebSocket 网关（`weila_init({ webSock })`，默认 `wss://api.voischat.cn/voischat/bridge`）。浏览器拿到的 cbts 换不到 WebSocket 会话（debug adapter 注释记录了 `31 授权失效` 的实测）。
- work 仓库控制台先例：自己的登录表单收明文密码后 `weila_login(account, password, countryCode, { md5: false })`。

结论：**生产上设备 webview 无法用现有 bridge 身份登录 SDK**。可选路径都需要外部协作：native 在 page params 里下发聊天凭据（account + md5 密码，配 `{ md5: true }`），或后端提供 token 换聊天会话的接口。这是产品决策，已在 lane 回复中向操作者提出。

本 lane 落地：

- dev/debug：`~/.vois/.env` 的 `VITE_DEBUG_CHAT_ACCOUNT` / `VITE_DEBUG_CHAT_PASSWORD` / `VITE_DEBUG_CHAT_COUNTRY_CODE`（取自 vois-webview-bridge 的固定调试账号，保持 HTTP 与聊天身份一致；值不进仓库、不打印）。
- 生产（无凭据）：聊天页渲染受控的不可用态（错误文案 + 重试入口），不静默空白；native 凭据路径接通后同一入口自然升级。

## 问题 2：麦克风权限（PTT 录音）

证据：

- SDK 采集 = `navigator.mediaDevices.getUserMedia({ audio: true })` + AudioWorklet（core bundle 内 `getUserMedia({audio:!0}` 与 4 处 audioWorklet 引用，`dist/worklets/weila_recorder.worklet.iife.js`）。
- bridge 有 `get-permissions` 查询协议，6 组里含 `audio-recording`，在所有受支持 App 构建已实现（`bridge-feature-support-and-navigation.md`）；但它是查询协议，不等于页面拿到 getUserMedia 授权。
- 本仓库 `permission-test.vue` 只测 get-permissions 与定位，从未调用 getUserMedia；native WebChromeClient（Android）/ WKWebView 媒体捕获（iOS）是否放行 H5 的 getUserMedia 无现有证据。

结论：**真机未证实**。桌面 DevServer 与 L2 无此问题；L3 真机验收时必须补一条 getUserMedia 探测（permission-test 页或 ego-browser 驱动），失败模式记入验证覆盖文档。PTT UI 按 `beforeStart` 门槛（`checkSendAllowed`）+ `onError` 回调设计，getUserMedia 被拒时走 PTT error 路径呈现，不崩页面。

## 问题 3：音频栈在旧内核（Chromium 70 floor）实测

探针：本仓库 `.tmp/w2-audio-probe/probe.mjs` 驱动缓存 Chromium 70 / 83 桌面快照（headless，fake media device），加载 core 2.0.1 的真实 worklet 与 opuslibs.wasm。

| 检查项 | Chromium 70 | Chromium 83 |
| --- | --- | --- |
| `AudioContext({sampleRate:16000}).sampleRate` | **48000**（options 是 Chrome 74+ 特性，静默忽略） | 16000 |
| `audioWorklet.addModule(blob:)`（真实 recorder worklet） | **AbortError** | ok |
| `audioWorklet.addModule(http:)`（同上） | **AbortError** | ok |
| AudioWorkletNode 实例化 | 不可达（模块没加载成） | ok |
| opuslibs.wasm（1 MiB）`instantiateStreaming` | 编译通过（实例化需 SDK 提供的 imports） | 同左 |
| `getUserMedia({audio:true})`（fake 设备） | 1 条音频轨 | 1 条 |

根因：core 的 worklet 源码（recorder 与 player 同构）带 class field 语法（`class o{readIndex;…}`），public class fields Chrome 74 起才可解析；addModule 的 AbortError 是"模块脚本加载或求值失败"的笼统包装（[SO 49972336](https://stackoverflow.com/questions/49972336/audioworklet-error-domexception-the-user-aborted-a-request)、[WebAudio#1581](https://github.com/WebAudio/web-audio-api/issues/1581)）。

结论：

- **音频功能的有效引擎下限是 Chrome 74**，不是 UI floor 的 70。70–73 上 `weila_audioInit` 必然失败，PTT 录音与音频播放不可用；UI 必须呈现受控降级（音频入口禁用 + 原因文案），接 core `createWeilaAudioInitController` 的 `onInitialInitError` / `onDeferredInitError`。
- 真实设备内核（Huawei WebView 92、iOS WKWebView 15+、Android 12+ WebView）≥ 74，不受影响。
- 修复归 work 侧（SDK 构建管线对内嵌 worklet 字符串做 legacy 降级），已列为向操作者提出的 work 侧小 lane 候选；修好后 Chrome 70 的 `sampleRate` 选项缺失是否影响编码还需复测（SDK 是否传递实际 ctx 采样率未从压缩产物确认）。
- `decodeAudioData`、getUserMedia、wasm 在 70 上机制完好；探针里 decode 的 EncodingError 是探针自造空 WAV 所致，非引擎信号。

## UI 消费面

| 页面/组件 | parts |
| --- | --- |
| `/chat` 会话列表页 | `useWeilaChatSessions` + `describeSession` + `useWeilaSessionCrud` |
| `/chat/session` 聊天页 | `useWeilaMessageHistory` + `useWeilaMessageListScroll` + `resolveMessageSenderInfos` + `useWeilaChatSend` + `useWeilaPtt` + `useWeilaAudioPlayback` + `useWeilaActiveSession` |
| SDK bootstrap（`src/weila/`） | core 单例：`weila_init` / `weila_login` / `weila_setFileUploader` / 音频 init 控制器；`getCore` getter 供全部 parts |

- 发送门槛按契约：composer 先 `checkSendAllowed()`，过门后清输入再 `sendText(text)`。
- 事件订阅 3 处上限（sessions / history / playback）由 parts 自管，页面不再自行 `weila_onEvent`。
- 状态归属：core 生命周期归 bootstrap 单例模块；会话数据归列表页实例、消息数据归聊天页实例（parts 是组件实例级 composable）；无 pinia store 中转层。
- 文案归属：SDK 消息树（`session.*`、`time.*`）走 `translateWeilaUi`，应用自有字符串全部在 `chat.*` 命名空间走本仓库 i18n。把应用 key 传给 SDK 翻译器会原样渲染 key（它的 miss 行为是返回 key 本身），两类翻译器不可混用。
- 测试：涉及 parts 的测试要从 `apps/website` 目录跑（`vp test src/...`）。从仓库根带路径过滤跑会用根 config，website 的 `test` 块（含 sdk-ui inline 与 core mock 接线）不生效，真实 core 在 jsdom 里模块初始化即崩；全量门禁 `vp run ready` 从根跑不受影响（workspace 任务图按包执行）。

## Native UI 复刻（2026-12-17 起）

参照源：真机 微喇 App（com.voistech.chat，疯狂星期五 登录）截屏 `.tmp/w2-native-ui/`（列表/单聊/群聊三张）；work 仓库 `WlAudioBubble.vue` 的语音气泡先例。色值从 PNG 实测。

### 色板（聊天域独立，不动全局 token）

| 用途 | 值 | 来源 |
| --- | --- | --- |
| 自侧气泡 / 发送键 / FAB / 徽标 / 新消息 / 在线 | `#00bb90` | 原生实测（≠ 本仓库全局 `--color-primary: #54b893`） |
| 自侧气泡文字/图标 | `#ffffff` | 原生 |
| 收侧气泡 | `--color-surface-field`（#f3f4f6，与原生实测同值） | 原生 = 现有 token |
| 页面底 | `--color-surface`（#f9fafb，同值） | 原生 = 现有 token |
| 暗色 | accent 不变；收侧气泡走暗色 `--color-surface-field` | 推导 |

### 列表页（原生标题：消息）

- 行扁平化：无卡片底/边框/阴影；头像 48px 左侧；第一行名字（semibold）+ 右侧时间（次要色）；第二行预览（次要色）+ 右侧未读徽标（accent 圆、白字、99+ 封顶）。
- 未读数 = `latestMsgData.msgId - readMsgId`（clamp ≥0，字段语义按安装版 d.ts 核对）。
- 删除：去掉常驻垃圾桶，改长按（约 500ms）弹确认（复用 BaseModal danger 与 `useWeilaSessionCrud`）。
- 时间格式：今天 HH:MM / 昨天 / yy/M/d。
- 延后（记录不做，不造假）：语音播放分段控制（自动/静音/当前频道，原生独有行为）、FAB 全局麦克风（我们 PTT 在 composer）。

### 聊天页

- 头部：返回 + 头像 + 名字（截断）。延后：在线状态（需设备在线数据接线）、翻译与溢出菜单按钮。
- 时间分隔线：与前一条消息间隔 > 5 分钟时插入居中次要色时间。
- 气泡：自侧 accent 底白字右对齐、大圆角、无头像、最大宽 ~70%；收侧 surface-field 底深字左对齐。群聊收侧：头像在气泡外左上 + 发送者名在气泡上方（仅他人消息）。
- 语音气泡：描边播放圆（自侧白 / 收侧深）+ CSS 波形条（静态高度、播放时动画，移植 work `wl-audio-bar` 模式）+ 真实时长 `N"`（`calculateAudioDuration(frameCount)`，core 导出）；播放中显示 `elapsed / total` 时钟（照搬 WlAudioBubble timeLabel 逻辑）。
- 新消息标注：进页时记录 session `readMsgId` 水位，`msgId > 水位` 的他人消息气泡下方 accent 小字「新消息」。
- Composer：输入胶囊 accent 描边 + `--color-surface-input` 填充；发送改 accent 方圆角纸飞机图标键（无文字）；图标行：图片 / 文件（相机、位置延后）；PTT = composer 右上方浮动的 accent 圆形麦克风 FAB（按住说话），移除现有圆形麦克风按钮与文字发送键。
- 延后：表情入口（无 picker 不放假图标）、相机拍摄、位置发送。

## 真机测试结论（2026-12-17，Mate 20 Pro / Android 10 / Huawei WebView 92）

- 头像/列表/气泡/分隔线/无横向溢出：真机全通过（头像 https 升级后 21/21 加载）。
- 音频 init：真机 `AudioContext` **无 audioWorklet**（Huawei WebView 版本号 92 但无该 API，实测 `'audioWorklet' in AudioContext.prototype === false`）。已落地 `audio-worklet-polyfill.ts`（ScriptProcessorNode shim：AudioWorkletProcessor 基类、registerProcessor、port 消息协议、node options 链），真机音频 init 成功、播放 wave 填充实测推进。
- PTT 录音：卡在最后一关——App WebChromeClient 未实现 `onPermissionRequest`，getUserMedia 静默拒绝（NotAllowedError，无弹窗）。原生侧补权限桥接后 H5 即可用，跟踪于 issue #110。
- 降级链路真机验证：init 失败 → 「当前设备不支持语音」+ PTT 禁用；polyfill 后自动解除。
- 上滚加载锚定、kickout 文案 + 重试：真机复现并通过。

## 真机音频遗留（2026-12-17 续）

- 播放：真机 `weila_playSingle` 在前置 `stopSingle` 握手处超时（`stopPlayAudio timeout`）。桌面同链路正常；ScriptProcessor shim 的 stop 响应保真度待深挖（player FSM 对 stop 的应答路径）。
- 录音（PTT）：两层叠加——Wi-Fi IP 的 HTTP 页面是非安全上下文（`navigator.mediaDevices` 不存在，web 安全模型）；即使走 adb reverse 的 localhost（安全上下文），仍被 App 的 WebChromeClient 静默拒绝（缺 `onPermissionRequest`，issue #110）。
- 测试建议：录音验证等原生权限桥接落地后回归；播放握手问题在 polyfill 内部，与 H5 业务层无关。

## 真机播放静默失败（2026-12-17 终）

- polyfill 后 init/录音链路已通，但真机点击语音播放**静默失败**：无 UI 态变化、无 console 错误、无错误日志（原子化验证：回底 → 命中可见播放键 → click → 4.5s 观察）。
- 对照：同一真机在 Wi-Fi IP 页面（非安全上下文）曾成功播放过一次（wave 填充推进）；localhost 安全上下文页则静默失败。差异维度（ctx 挂起态、FSM 状态残留、采样率链路）待 FRESH SESSION 深挖。
- 结论：**真机音频播放当前不可用**（录音另有 issue #110 原生权限阻塞）。两项均属 SDK player FSM 与 polyfill 的握手保真度问题，业务层无涉及；桌面与真实 AudioWorklet 引擎不受影响。

## 播放静默失败根因定案（2026-12-17 深挖 session）

抓包还原 + 真机探测把「静默失败」拆成 shim 的**四个叠加缺陷**（无一是 SDK 本体或业务层问题；挂起态假说被实测否定）：

1. **port 投递忽略 onmessage（直接死因）**。SDK worklet 用 `this.port.onmessage = handler` 挂接收器，宿主侧用 `port.addEventListener`；shim 的 `deliver()` 只投递 addEventListener 注册者，且 `PolyfilledWorkletNode` 构造时 `processor.port = sharedPort` 把基类构造期挂了 handler 的旧 port 整体替换。**全部 node→processor 请求（OPEN/START/STOP/PUT_DATA/POS）被丢弃** → `openPlayer` 必然 5s 超时（`请求超时 1`），FSM actor onError 吞错回 idle。UI 侧 `playSingle` 在 FSM send 后即返回 true → 图标翻 pause（=捕获 10:07 实测的 pause 图标），进度轮询拿不到 POS_RSP。SDK 日志 prod 静默 + xstate actor 错误不冒泡 = 「无 UI 态变化、无日志」的静默外观。
2. **source-node connect TypeError**。SDK `startAudioSource` 的 `bufferSource.connect(workletNode)` 以普通对象为目标，Blink 抛 `TypeError: Overload resolution failed`（真机实测），下一行 `node.connect(destination)` 永不执行 → ScriptProcessor 不进渲染图。修掉 (1) 后这是下一层；shim 节点无输入也渲染（400ms 触发 4 次 onaudioprocess 实测），故对 shim 的 source 边可以直接丢弃。
3. **process() payload 形状错**。Web Audio 的 `outputs[0]` 是声道数组（`outputs[0][0]` = 首声道），shim 原来传扁平 `[ch0]`：player 的 `outputs[0].forEach(pull)` 会把采样值当声道拉、recorder 的 `inputs[0][0]` 读错。
4. **声道镜像缺失**。player 节点 `channelCount:2`，shim 只回填 ch0，ch1 静音。

另：「曾成功一次的 wave 填充」是播放态 CSS 动画的误观察——`animating` class 在 `playing && !paused` 即触发，progressMs=0 时 16 根条全暗+动画；进度条填充由 `progressMs`（POS_RSP）驱动，而 POS_RSP 在 shim 破损下从未到达。真机播放从未出过声。

修复：`audio-worklet-polyfill.ts` 四项全修（deliver 双通道投递 + 接收器 re-home 到共享 port、`createBufferSource`/`createMediaStreamSource` 包装丢弃指向 shim 的 connect 边、process() 按规范声道数组传参、ch0 镜像到其余声道）。desktop 原生 worklet 引擎不装 polyfill，路径不变。spec 8/8 覆盖双向投递/re-home/connect 绕行/镜像/直通/未知名拒绝。

桌面回归（Chromium 83 @ 8091 预览）：`shimActive:false`、播放后 filledBars 1→3→6→9→11→14 推进、~3s 时图标自动翻回（FINISH_PLAY→PLAYING_END 链完整）、无错误。

真机复测（2026-12-18，Mate 20 Pro / Huawei WebView 92，8091 预览，CDP 注入 AudioContext 探针 + `adb reverse tcp:8091`）：**全链路通过**。

- 探针：SDK `AudioContext` 创建即 `{rate:16000, state:"running"}`（挂起态假说在真机再次否定）。
- 播放（数据追踪到 `data-msg-id` 气泡）：图标翻 pause，filledBars 0→1→3→6→9→11→14 推进，~4s 图标自动翻回（FINISH_PLAY→PLAYING_END）。playedFrames 只有 processor 在 `process()` 里解码并拉 PCM 进输出缓冲才推进，即渲染环真实运转。
- 暂停/继续（`data-msg-id` 追踪 + `elementFromPoint` 校验落点）：暂停后 filledBars **冻结在 6/16 持续 1.8s**（非播完态），继续点击后 **6→8→10→12→14→16 从暂停点续跑**（非重播）并自动翻回。
- 顺带修复（7d62653）：暂停态气泡点击原本永远重入 pause（`togglePlay` 只看 `playingAudioId`，resume 分支不可达）——全引擎一致，真机暂停确认后才暴露；已修 + 页面测试钉住 play→pause→resume 路由。
- 设备复测脚本留档：`apps/website/.tmp/w2-play-dig/`（device-play-test / device-pause-probe / shim-desktop-test / desktop-play-test + cdp 驱动）。

### WPT 标准测试直跑（2026-12-18，操作者要求收口）

WPT `webaudio/the-audio-api/the-audioworklet-interface` 的语义子集（messageport / construction / registerprocessor-called-on-globalthis / throw-onmessage，共 4 文件 23 断言）已 vendor 进仓库并在 chromium 83 强制 shim 下**全绿**：

- vendor 与 runner：`apps/website/scripts/verify/audioworklet-wpt/`（`run.mjs` 起 basename 静态服务 + chromium 83 无头 + CDP 注入 shim preload；shim 源码经 `stripTypeScriptTypes` 后 JSON 嵌入——shim 含反引号模板串，严禁模板字面量插值）。report stub 顶替 ESM-only 的 testharnessreport.js 并注册 2021-era harness 的回调（**回调须走全局 `add_result_callback(fn)`，`setup()` 属性形式被该版本静默忽略**）。
- WPT 暴露并已补齐的 shim 缺口：`audioWorklet.port`（真 MessageChannel 端口，`instanceof MessagePort` ✓）+ 模块作用域 `port` 参数；`registerProcessor` 的 globalThis 挂载（eval 窗口期）；per-context 注册表（A 上下文的模块不再满足 B 的构造）；未注册名抛 `InvalidStateError` DOMException；节点表面属性（numberOfInputs/Outputs、channelCount 等）；构造即自动接入 `ctx.destination`（真实 AudioWorkletNode 从构造起渲染，ScriptProcessor 不入图不渲染）；onmessage 抛错隔离（抛错接收器不饿死协议）。
- 既有结论全部复验：messageport 2/2、construction 12/12、globalthis 7/7、throw-onmessage 1/1、sanity 1/1。
- 真机（新构建）复验通过：播放 bars 0→14 + 4s 自动翻回；暂停冻结 5/16、继续 6→11 从暂停点续跑。
- 未 vendor 的 WPT 子集（rendersizehint / lifetime / automatic-pull / audioparam 等）依赖 OfflineAudioContext 确定性渲染，ScriptProcessor 无离线语义，属已知边界；后续如需可在真机 DevServer 会话扩展。

### 工具链漂移记录（非本 lane）

- `vp run ready` 裸名在新工具链下解析为 `vois-app-webview-next#ready`；其 `vp run -r test` 阶段在 root `tests/*` 与 `packages/apipost` 的 vitest 套件整体失败（「Vitest failed to find the current suite」，8 个 suite，与本 lane 无关的预存问题，等待上层裁决是否修/豁免）。
- website 域内口径全绿：`vp run --no-cache website#build` exit 0、root 口径 `vp check` exit 0（0 errors）、scoped suites 绿（session 19/19、weila 41/41、polyfill 8/8）；apps/website 域单跑 `vp check` 时可见 6 个预存 `sdk-ui/i18n` TS2307（域内解析伪影，root 无）。
- 多会话并发跑 vitest（共享虚拟存储）时多文件套件偶发 `reading 'config'` 错误，单跑皆绿。
