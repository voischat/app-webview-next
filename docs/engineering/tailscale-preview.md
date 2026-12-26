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

## 更新

在 vois-kvoon 上：

```powershell
cd C:\Users\a1176\voischat\web-preview
git fetch origin main
git checkout --detach origin/main
vp run website#build
```

`vp preview` 每次请求都从 `dist` 读文件，构建完刷新页面即可，不用重启服务。部署 worktree 现在停在 `deploy/web-preview` 分支并带一个 `allowedHosts` 补丁提交；补丁合并进 `main` 后用上面的 `git checkout --detach origin/main` 切回主线即可。

## 验证

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://vois-kvoon.tail828f5b.ts.net:8443/
curl -s -o /dev/null -w '%{http_code}\n' https://vois-kvoon.tail828f5b.ts.net:8443/__vois-bridge/access-token
```

两条都应返回 200。不要把 token 内容打到终端或文档里。
