# Tailscale 预览站

`main` 与每个 PR 的构建产物由 vois-kvoon（Windows，大陆网络）上同一台 Vite preview（端口 4174）提供，经 Tailscale Serve 暴露给 tailnet，路径带仓库名段。当前地址：

- main：`https://vois-kvoon.tail828f5b.ts.net:7444/app-webview-next/main/`
- PR：`https://vois-kvoon.tail828f5b.ts.net:7444/app-webview-next/pr-<number>/`（部署成功后由 CI 自动留在 PR 评论里）

2026-12-29 统一：main 不再部署到旧的 `https://vois-kvoon.tail828f5b.ts.net:8443/`——该地址现在只返回一个携带 hash 的跳转页指向新 main URL，不会再出现旧内容。4173 与保活循环保留但只服务这个跳转页。「切换 runbook」一节（主机改名 preview.tail828f5b.ts.net、443 接管）整体作废未执行，也不再需要：带端口与路径段的当前地址就是长期地址。

## 为什么不用 Cloudflare Pages

Cloudflare Pages 只托管静态文件，没有 `/v2` 与 `/__vois-bridge/*` 的同源后端，登录与设备聊天的 SDK 会话都建立不起来；海外来源的登录会话还会被服务端清除。Tailscale 预览跑的是仓库自己的 `vp preview --debug`，同一进程里有：

- `/v2/*` → `https://api.voischat.cn` 的 HTTP 反代
- `/voischat/*` → `https://api.voischat.cn` 的 WebSocket 反代（dev 构建用同源代理；构建产物里 SDK 直连 `wss://api.voischat.cn/voischat/bridge`）
- `/__vois-bridge/access-token`、`/__vois-bridge/login`：`voisBridgeAuth` 在 Node 侧向网关 TCP 登录并铸造 token；`--debug` 让页面启用固定调试账号登录与 WebView debug 采集
- 出口是 vois-kvoon 的大陆 IP

Tailscale Serve 只对 tailnet 开放，没有开 Funnel：调试服务器会把固定调试账号的 token 交给任何能访问它的人。

## 运行位置

| 项 | 值 |
| --- | --- |
| 主机 | vois-kvoon（`100.125.104.104`） |
| 预览根目录 | `C:\Users\a1176\voischat\web-preview\previews\<repo>\`（`main` 与 `pr-<n>` 各一个子目录） |
| 本地地址 | `http://127.0.0.1:4174`（`vp preview --outDir ...\previews`，`--bypass-lock`） |
| tailnet 地址 | `https://vois-kvoon.tail828f5b.ts.net:7444` → `http://127.0.0.1:4174` |
| 遗留地址 | `https://vois-kvoon.tail828f5b.ts.net:8443` → 4173（保活循环持有）→ 只服务跳转页 |
| 部署 | `ci.yml` 的 `deploy-tailscale`（main）与 `deploy-tailscale-pr`（每个 PR），均自带 4174/7444 幂等 bootstrap |
| 远程修复 | `repair-preview` workflow（`gh workflow run repair-preview.yml --ref main`）：诊断 + 幂等重启 4174 |

443 上是 magpie 网关（tailscale serve 的 443 条目，2026-12-28 实测返回 401 JSON，证书也是本节点签发的），所以站点挂在 8443。切换 runbook 会把 443 条目改指预览——这是破坏性一步，执行前确认 tailnet 内无人依赖 magpie 的 tailnet 入口，并抄下原目标用于回滚。7443 与 30215 两个条目任何情况下都不要动。

`schtasks /Create /SC ONLOGON` 在这台机器上非管理员会被拒绝（Access is denied），所以常驻依赖 Startup 文件夹。从 T3 会话里手动拉起循环时用 WMI 创建进程，避免进程随会话结束被杀：

```powershell
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\Users\a1176\.vois\web-preview.ps1"' }
```

## 切换 runbook：preview.tail828f5b.ts.net（去掉端口）

在 vois-kvoon 上用 PowerShell 粘贴执行（本节 commands 均未执行过，写成可直接粘贴的形式）。改名影响三条：旧主机名 `vois-kvoon.tail828f5b.ts.net` 在第 3 步后立即停止解析，先通知使用者再改名；GitHub runner `VOIS-KVOON` 与 `deploy-tailscale` 流水线不受影响（label 存在 runner 本地配置，与 tailscale 主机名无关）；节点 IP `100.125.104.104` 不变，serve 条目保留，证书按新名字重新签发（首次访问新名字会慢几秒）。

第 0 步（仓库侧前置）：`apps/website/vite.config.ts` 的 `tailscaleServeHosts` 必须已包含 `preview.tail828f5b.ts.net` 且已合入 main——未合入时新 URL 会被 Vite 主机检查 403。本 lane 已加入该名单（随本 lane 合入 main 后生效），serve worktree 在第 1 步 git 更新到携带名单的 main 即可用。

```powershell
# 1. 让 serve worktree 用上允许新主机名的配置（CI 只镜像 dist，不改 worktree 源码，所以要手动 git 更新）
cd C:\Users\a1176\voischat\web-preview
git fetch origin main
git checkout --detach origin/main
Get-NetTCPConnection -State Listen -LocalPort 4173 -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique |
  ForEach-Object { Stop-Process -Id $_ -Force }
# keep-alive 循环 30s 内拉起新配置；确认旧地址仍 200：
curl.exe -s -o NUL -w "%{http_code}`n" https://vois-kvoon.tail828f5b.ts.net:8443/

# 2. 读取当前 serve 配置，把 443 条目的目标抄下来（回滚要用）
tailscale serve status

# 3. 改名 vois-kvoon → preview；旧主机名从此停止解析，书签移到新地址
tailscale set --hostname=preview
curl.exe -s -o NUL -w "%{http_code}`n" https://preview.tail828f5b.ts.net:8443/

# 4. 【破坏性】443 条目从 magpie 网关改指预览；8443 保留不动作过渡回退
tailscale serve --bg --https=443 http://127.0.0.1:4173

# 5. 从另一台 tailnet 设备验证（不是这台 Windows）：
# curl -s -o /dev/null -w '%{http_code}\n' https://preview.tail828f5b.ts.net/
# curl -s -o /dev/null -w '%{http_code}\n' https://preview.tail828f5b.ts.net/__vois-bridge/access-token
# 两条都应 200。不要把 token 内容打到终端或文档里。

# 6. 新 URL 确认后移除 8443 过渡监听（off 只删这一个条目，其余条目不动）：
tailscale serve --bg --https=8443 off
```

回滚（每条都可单独粘贴）：

```powershell
# 443 还给 magpie 网关：把第 2 步抄下的目标原样放回（同端口重设即覆盖该条目）
tailscale serve --bg --https=443 <第 2 步抄下的目标>
# 覆盖未生效就先 off 再设：
# tailscale serve --bg --https=443 off

# 恢复 8443 过渡监听：
tailscale serve --bg --https=8443 http://127.0.0.1:4173

# 改名回退（证书按旧名字重新签回，旧 URL 恢复解析）：
tailscale set --hostname=vois-kvoon
```

不要使用 `tailscale serve reset`——它会清掉全部 serve 条目，包括 magpie 网关、7443 与 30215。

## 仓库侧要求

`apps/website/vite.config.ts` 的 `server.allowedHosts` 与 `preview.allowedHosts` 列出 `tailscaleServeHosts`：目前是 `vois-kvoon.tail828f5b.ts.net`、`kais-mbp.tail828f5b.ts.net` 和 `preview.tail828f5b.ts.net`（最后一个为本 lane 为改名 runbook 加入）。Vite 的主机检查会 403 掉 Tailscale Serve 转发来的 Host 头；只列精确主机名，不用 `.ts.net` 通配，避免其他 tailnet 的节点名绕过检查。

## 自动部署（CI runner）

main push → `ci.yml` 的 `deploy-tailscale` job（`needs: check-and-test`，只在 main push 触发）跑在 vois-kvoon 上的 self-hosted runner（名字 `VOIS-KVOON`，非管理员安装于 `C:\Users\a1176\actions-runner`，登录自启走 Startup 的 `gh-runner.cmd`，里面是一个防崩循环）：`vp install` → `vp run website#build` → `robocopy /MIR` 把 dist 镜像进 serve worktree → 刷新 web-preview 依赖 → 弹 4173 上的 preview。构建期间旧 `dist` 继续服务，弹服务器之外不停机。并发由 `concurrency: deploy-tailscale` 收敛（新 push 取消旧部署）；runner 离线时 job 排队，机器上线后按 push 时的 SHA 补部署。部署不等 CI 之外的签名/审批。

**为什么不用 30s 轮询脚本**：轮询版部署过一版（2026-12-28 上午），被 CI runner 方案替代——部署历史/重试在 Actions UI、`needs` 天然实现「CI 绿才部署」、且部署跑在真正运行站点的那台机器上，GitHub↔tailnet 不需要任何凭据。轮询版被证明的问题是它会把 `web-preview` worktree 的 git 状态当作部署状态源，与手动操作竞争。

## Per-PR 预览

每个 PR 有独立静态预览 `https://vois-kvoon.tail828f5b.ts.net:7444/app-webview-next/pr-<number>/`。URL 里的 `app-webview-next` 段来自 `github.event.repository.name`，多个仓库共用同一个 previews 根目录也不会互相覆盖。改名 runbook 跑完后主机名变为 `preview.tail828f5b.ts.net`，端口不变。

CI 由 `ci.yml` 的 `deploy-tailscale-pr` job 驱动：`pull_request` 的 opened/synchronize/reopened/closed 触发，与 `check-and-test` 并行跑在同一台 vois-kvoon runner 上，无 `needs`，合入门禁由 PR 自己的 checks 承担。opened/synchronize/reopened 先跑一段幂等 bootstrap：创建 `C:\Users\a1176\voischat\web-preview\previews\<repo>\` 根目录；4174 没有监听时才经 WMI 启动预览服务器（进程在 job 结束后存活），命令是 `vp preview --outDir C:\Users\a1176\voischat\web-preview\previews`，与 4173 用同一个 vp、同一个 serve worktree，allowedHosts 检查同样生效；服务器根在共享的 previews 目录上，URL 里的仓库段正好解析到对应仓库的子目录；`tailscale serve --bg --https=7444` → `http://127.0.0.1:4174` 的映射只在缺失时添加；bootstrap 任何失败写入 step summary，job 不失败。随后以 `--base /app-webview-next/pr-<number>/` 构建，`robocopy /MIR` 只镜像 `previews\<repo>\pr-<number>\`，不动 main 的 dist，也不动其他 PR 的目录。部署成功后 job 会把预览 URL 作为 PR 评论留下（带 `<!-- vois-tailscale-preview -->` 隐藏标记与构建 SHA；后续 push 原地更新同一条评论，不刷屏），closed 时把该评论改写为「预览已移除」。closed 事件只删除该 PR 的目录。并发组带仓库名与 PR 号，新 push 取消旧的部署。

构建用 `--base` 是 production build，不带 `--debug`：debug 插件会注入 `<base href="/">`，把子路径预览清空。hash 路由（createWebHashHistory）把所有深路径收在 `#/` 之后，静态目录 serve 就够了。

可选加固：在 `C:\Users\a1176\.vois\web-preview.ps1` 里加一段只管 4174 的重启守护，写法照抄 4173 的循环，vp preview 崩溃后不必等下一次 PR push 才恢复。不做也不影响 CI bootstrap。

验证（在另一台 tailnet 设备上执行）：

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://vois-kvoon.tail828f5b.ts.net:7444/app-webview-next/pr-<number>/
```

应返回 200；PR 关闭后同一 URL 返回 404。落地后第一个 push 的 PR 就是这条验证的实例。

CI bootstrap 不可用时的兜底：作者可以在自己的 Mac 上跑 `vp preview --host --port <空闲端口>`，再加 `tailscale serve --bg --https=<7440+n> http://127.0.0.1:<端口>`，PR #141（`kais-mbp.tail828f5b.ts.net:7444`）就是这个模式。

7444 是新增的 serve 条目；443、7443、8443、30215 一律不动。

## keep-alive 循环（仅保活，不再部署）

`web-preview.ps1` 只负责保活：4173 没有监听就 `vp preview`，30s 一轮。手动触发部署（CI 故障时的逃生门）：

```powershell
cd C:\Users\a1176\voischat\web-preview
git fetch origin main
git checkout --detach origin/main
vp install --frozen-lockfile --prefer-offline
cd apps\website
vp build
# 然后重启 4173 上的 node（循环会自动拉起），或整台机器重启后登录即恢复
```

runner 离线排查：`C:\Users\a1176\actions-runner\_diag\*.log`；进程 `Runner.Listener.exe`；自启脚本 `gh-runner.cmd` 内置 5s 重启循环，父进程是 WMI（脱离登录会话）。

## 手动更新

先停 loop 进程（`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'web-preview\.ps1' }` 找到后 Stop-Process），再：

```powershell
cd C:\Users\a1176\voischat\web-preview
git fetch origin main
git checkout --detach origin/main
vp run website#build
```

`vp preview` 每次请求都从 `dist` 读文件，构建完刷新页面即可，不用重启服务。改完 loop 脚本或手动操作后，用上面「自动部署」前的 `Invoke-CimMethod` 命令把循环拉起。

## 验证

目标地址（runbook 跑完之前，把主机名换成 `https://vois-kvoon.tail828f5b.ts.net:8443`）：

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://preview.tail828f5b.ts.net/
curl -s -o /dev/null -w '%{http_code}\n' https://preview.tail828f5b.ts.net/__vois-bridge/access-token
```

两条都应返回 200。不要把 token 内容打到终端或文档里。
