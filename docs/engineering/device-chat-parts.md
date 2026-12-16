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
