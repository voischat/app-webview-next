---
description: 'Lane 交接简报：把 AudioWorklet polyfill 从 app-webview-next 抽成 work 仓库的独立包（packages/polyfill）。目标读者：work 仓库的新 T3 Code session。'
---

# Polyfill 上收 work 仓库 — 交接简报（2026-12-18）

## 背景与目标

app-webview-next 的设备聊天 lane（PR #104）在真机（Mate 20 Pro / Huawei WebView 92，无 AudioWorklet API）上落地了一个 ScriptProcessorNode 形态的 AudioWorklet polyfill，已通过 WPT 官方语义子集验证（chromium 83 强制 shim 下 23/23 断言全绿）并真机出声验证。操作者决定将其上收为 **work 仓库的独立包**（建议 `packages/polyfill`），使所有 work core 消费端（console、其他 WebView 宿主）受益。本文件是完整交接：源材料、已封存的契约、验证资产、抽包步骤。

## 源材料（app-webview-next，本仓库，PR #104 分支 worktree/w2-device-chat）

- **shim 本体**：`apps/website/src/weila/audio-worklet-polyfill.ts`（单文件 ~270 行，零 npm 依赖，仅依赖 Web 平台 API；Chrome 70 floor）。这是唯一需要搬运的生产代码。
- **单元 spec**：`apps/website/src/weila/audio-worklet-polyfill.spec.ts`（8 测试：投递双向/接收器 re-home/payload 克隆/connect 绕行/全声道/释放/拒名）。
- **compat spec**：`apps/website/src/weila/audio-worklet-polyfill.compat.spec.ts`（7 测试：**真实 SDK worklet bundle + 真实 opuslibs.wasm 的 recorder→player opus 回程**、payload 克隆、fifo、close、process() 声道数组形状、InvalidStateError、全声道交接）。注意它从 `apps/website/node_modules` 与 `public/` 解析 SDK worklet 与 wasm 路径——work 仓库里 SDK 是第一方，路径要相应改。
- **WPT vendor + runner**：`apps/website/scripts/verify/audioworklet-wpt/`（vendor：WPT messageport / construction / registerprocessor-called-on-globalthis / throw-onmessage 四个官方测试 + 官方 processors + **2021-era testharness**；runner：chromium 83 无头 + CDP + 强制 shim preload）。23/23 断言全绿就是在这个目录跑出来的。

## 已封存的行为契约（抽包时必须原样保留）

shim 在真机与 WPT 上验证过的关键决策，逐条列出（详细叙述见 `device-chat-parts.md` 的「播放静默失败根因定案」与「WPT 标准测试直跑」两节）：

1. **投递双通道**：SDK worklet 用 `port.onmessage`、宿主用 `addEventListener`——投递必须两条都走（真机死因）。且 processor 的接收器要从基类构造期的 detached port **re-home** 到共享端口对。
2. **payload 结构化克隆**：`postMessage` 时深拷贝（recorder 帧是 wasm 堆上的视图，不克隆则每帧别名最后一帧）。
3. **per-context 注册表**：WeakMap<ctx, Map>——A 上下文的模块不得满足 B 的构造。
4. **未注册名抛 `InvalidStateError` DOMException**（WPT construction-before-module 精确断言）。
5. **节点表面属性**：numberOfInputs/numberOfOutputs/channelCount/channelCountMode/channelInterpretation。
6. **构造即自动接入 `ctx.destination`**（真实 AudioWorkletNode 从构造起渲染，ScriptProcessor 不入图不渲染；`AudioNode.connect` 同端点幂等，SDK 的显式 connect 不冲突）。`destination` 在接口上是可选的，真实 context 必有。
7. **`process()` 收到规范声道数组**（`outputs[0]` 是声道数组、覆盖全部输出声道），`return false` 释放节点并静默。
8. **onmessage 抛错隔离**：抛错接收器不得饿死协议（WPT throw-onmessage）。
9. **`audioWorklet.port` 是真 MessagePort**（MessageChannel 双端口），模块作用域暴露 `port` 参数（`new Function(..., 'port', src)` 传入同一 channel 的另一端）——WPT messageport 全文依赖。
10. **`registerProcessor` 在 eval 窗口期挂 globalThis**，finally 卸载（WPT registerprocessor-called-on-globalthis）。
11. **payload 深拷贝含反引号转义**：runner 把 shim 源码嵌入 preload 时必须 JSON.stringify，严禁模板字面量插值（shim 的错误消息含反引号，会提前终结模板串——踩过的坑）。

## 抽包步骤建议（work 仓库 session）

1. 新 worktree lane（work 仓库的常规 lane 流程）。
2. `packages/polyfill`：tsdown 构建，入口导出 `installAudioWorkletPolyfill` + `PolyfilledWorkletNode`（`ShimmedAudioContext` 类型一并导出，测试桩要用）。零依赖，types 走 src 或 dts 均可。
3. 迁移 shim 本体 + 两个 spec + WPT vendor/runner。runner 的 shim 源路径与 compat 的 SDK 资产路径按 work 仓库布局调整（SDK worklet/opus wasm 在 work 是第一方源码/资产）。
4. 验收门槛：WPT 23/23 在 chromium 83 强制 shim 下全绿 + compat 回程绿 + 单元绿。runner 用法见 vendor 同级的 `run.mjs` 头注释。
5. 发布：沿用 work 的 release-asset tarball 模式（同 `@vois/weila-sdk-core@2.0.1` / `@vois/weila-sdk-ui@0.2.0` 的 GitHub Release 资产渠道）。
6. **app-webview-next 侧的切换**（第二个 app 侧 lane，work 包发布后）：catalog 加 `@vois/polyfill` tarball 条目 → `apps/website/src/weila/core.ts` 的 `installAudioWorkletPolyfill` 改 import → 删除本地 shim + spec → 真机复验（播放/暂停/继续，判据与脚本同 `apps/website/.tmp/w2-play-dig/`）→ WPT runner 指向包内 shim 源复跑。
7. 若 core 本体也要消费（work 侧 console 等），直接 import 该包即可——shim 的 install 是幂等守卫（原型已有 audioWorklet 即早退），多次调用/多宿主安全。

## 协调点

- app 侧消费切换之前，app 的本地 shim 与 work 包会短暂并存（两份实现、同一行为契约——本文件的契约清单是唯一真源）。
- 已知边界（记录在 device-chat-parts.md）：WPT 的 OfflineAudioContext 渲染类子集（rendersizehint/lifetime/automatic-pull/audioparam）不在 vendor 内——ScriptProcessor 无离线语义，是 shim 形态的固有边界，非缺陷。
- 环境坑（复跑 runner 时）：多会话并发跑 vitest 共享虚拟存储会偶发 runner 级错误，单跑皆绿；`adb reverse tcp:8091/tcp:5173` 在设备重插后要重设。
