# Tailscale 预览站

`main` 的构建产物由 vois-kvoon（Windows，大陆网络）上的 Vite preview 提供，经 Tailscale Serve 暴露给 tailnet：

https://vois-kvoon.tail828f5b.ts.net:8443/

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
| 主机 | vois-kvoon（`100.125.104.104`，MagicDNS `vois-kvoon.tail828f5b.ts.net`） |
| 部署目录 | `C:\Users\a1176\voischat\web-preview`（worktree） |
| 本地地址 | `http://127.0.0.1:4173` |
| tailnet 地址 | `https://vois-kvoon.tail828f5b.ts.net:8443` → `http://127.0.0.1:4173` |
| 启动命令 | `vp preview --host 127.0.0.1 --port 4173 --strictPort --debug`（工作目录 `apps\website`） |
| 循环启动脚本 | `C:\Users\a1176\.vois\web-preview.ps1`（每轮先看 4173 有没有监听，没有才启动；退出 3 秒后重试） |
| 登录自启 | Startup 文件夹的 `vois-web-preview.cmd` 隐藏运行上面的 ps1 |
| 日志 | `C:\Users\a1176\.vois\web-preview.log`（含 vite 解析后的配置，按本机日志对待） |
| Tailscale 配置 | `tailscale serve --bg --https=8443 http://127.0.0.1:4173` |

443 已被 magpie 网关占用，所以站点挂在 8443；Tailscale 的三个既有条目（443 / 7443 / 30215）不要动。

`schtasks /Create /SC ONLOGON` 在这台机器上非管理员会被拒绝（Access is denied），所以常驻依赖 Startup 文件夹。从 T3 会话里手动拉起循环时用 WMI 创建进程，避免进程随会话结束被杀：

```powershell
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\Users\a1176\.vois\web-preview.ps1"' }
```

## 仓库侧要求

`apps/website/vite.config.ts` 的 `server.allowedHosts` 与 `preview.allowedHosts` 列出 `tailscaleServeHosts`：`vois-kvoon.tail828f5b.ts.net` 和 `kais-mbp.tail828f5b.ts.net`。Vite 的主机检查会 403 掉 Tailscale Serve 转发来的 Host 头；只列精确主机名，不用 `.ts.net` 通配，避免其他 tailnet 的节点名绕过检查。

## 自动部署（CI runner）

main push → `ci.yml` 的 `deploy-tailscale` job（`needs: check-and-test`，只在 main push 触发）跑在 vois-kvoon 上的 self-hosted runner（名字 `VOIS-KVOON`，非管理员安装于 `C:\Users\a1176\actions-runner`，登录自启走 Startup 的 `gh-runner.cmd`，里面是一个防崩循环）：`vp install` → `vp run website#build` → `robocopy /MIR` 把 dist 镜像进 serve worktree → 刷新 web-preview 依赖 → 弹 4173 上的 preview。构建期间旧 `dist` 继续服务，弹服务器之外不停机。并发由 `concurrency: deploy-tailscale` 收敛（新 push 取消旧部署）；runner 离线时 job 排队，机器上线后按 push 时的 SHA 补部署。部署不等 CI 之外的签名/审批。

**为什么不用 30s 轮询脚本**：轮询版部署过一版（2026-12-28 上午），被 CI runner 方案替代——部署历史/重试在 Actions UI、`needs` 天然实现「CI 绿才部署」、且部署跑在真正运行站点的那台机器上，GitHub↔tailnet 不需要任何凭据。轮询版被证明的问题是它会把 `web-preview` worktree 的 git 状态当作部署状态源，与手动操作竞争。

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

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://vois-kvoon.tail828f5b.ts.net:8443/
curl -s -o /dev/null -w '%{http_code}\n' https://vois-kvoon.tail828f5b.ts.net:8443/__vois-bridge/access-token
```

两条都应返回 200。不要把 token 内容打到终端或文档里。
