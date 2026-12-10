---
description: '设备管理接口的当前需求：以 api-reference/subuser.json 和 vp run docs:apipost:diff 为准。'
---

# 设备管理接口

## 来源

- 快照：`api-reference/subuser.json`，44 个 `/v2/subuser/*` 接口。
- 刷新：`vp run docs:apipost`。
- 对比：`vp run docs:apipost:diff`；字段级契约在 `apps/website/src/utils/device-api.ts`。
- 查询：`vp run apipost -- show device-get-detail`、`vp run apipost -- search 提醒`。
- 历史谈判记录保留在 git 历史里，不再维护长表。

## 仍待后端

| 项           | 缺什么                                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| A3 群资料    | `group-get`：`intro`、`created_at`、`member_count`                                                                           |
| A4 群介绍    | `group-change-name` 加 `intro`，或单独 `group-change-intro`                                                                  |
| A6 会话设置  | 群和联系人的 `muted`、`share_location`、`broadcast`、`pinned`                                                                 |
| A2 能力字段  | `device-get-detail` 缺 `administrator`、`emergency_forbid`、`monitor_support`、`volume_max`、`button_define`、`web`；`active_at` 只到日期 |
| A7 清空聊天  | `device-clear-messages`                                                                                                      |
| A8–A11       | 锁定/解锁、关机、音量、按键联系人                                                                                            |
| 提醒删除     | `delete-reminder` 曾返回成功但不生效，需真机回归                                                                             |

## 已交付

改名、联系人增删查、紧急联系人及配额、轨迹、上报设置、群列表与成员、待续费列表、充值记录、建单、微信支付（`/v2/pay/*`）。

A5 实时位置：`loc-get-realtime-location`（请求 `user_id`，返回 `location: {dir, lat, lng, rad, spd, ts, type}`；`rad` 为精度米，`ts` 为 Unix 秒，`type` 0 gcj02 / 1 wgs84）。位置页每 10 秒轮询。2026-12-10 生产环境 `https://api.voischat.cn` 对该路由仍回 404，路由上线前页面回退到当天 `track-get` 最后一点。106 集成后端（`http://192.168.0.106`）已上线，实测离线设备返回 `errcode: 0`、`location: null`，页面按没有实时位置处理。

## 文档问题

- `device-get-detail` 的响应示例有 `emergency_support`，字段表没有。
- `reminder-get-all` 的示例仍是 `[0..6]`，字段说明是 1–7。
