---
description: '跟进中的工程方向。每条带触发条件、落地路径和验收标准；完成后移入对应工程文档并从这里删除。'
---

# 工程方向

## 模板 lint 迁移到 oxlint（等 oxc#15761）

现状：oxlint 1.97 已覆盖 `.vue` 的 `<script>` 块（`vp check` 实测可报 script 层问题），但模板语法不解析，`no-unused-vars` 等规则对 `.vue` 整文件忽略。模板规则的唯一执行链仍是 `lint:template`（ESLint + vue-eslint-parser + `packages/lint-config` 自研规则）。

- **触发条件**：oxc-project/oxc#15761（SFC Template Support）进入 vite-plus 捆绑的 oxlint 版本。
- **落地路径**：用 `node_modules/vite-plus/docs/guide/migrate-rules.md` 的规则映射把 `packages/lint-config` 的模板规则逐条迁到 oxlint（自研规则改写为 oxlint js plugin 或确认上游等价规则），迁移完成后删除 `lint:template` ESLint 链与 `eslint` 依赖。
- **验收**：`vp run ready` exit 0；迁移前后对全量 `.vue` 的规则告警集合作 diff，无规则静默丢失；Chrome 70 无关（lint 是构建期工具）。
- **风险**：oxc 模板解析初期对指令/插槽等语法的覆盖可能不全，迁移以规则逐条对照推进，不一次性切换。
