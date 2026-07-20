# Prototype Parity Checklist

对照 `plan/hermes-flux-ui-prototypes/vXX.html` 与 `plan/策划/方案.md`。

## 全局

- [x] 引用 `@hermes-flux/ui-prototype/styles/shells.css`
- [x] 无 app 私有 `--flux-color-*` 主题
- [x] mock 数据来自 `@hermes-flux/ui-mock`

## v01 Landing

- [x] sticky nav · Hero eyebrow · 三域卡片 · 四原则 · 架构 SVG · CTA · footer
- [x] Hero mock 三栏 mini chat

## v02 Chat

- [x] grid `260px / 1fr / 380px`
- [x] 会话分组列表 · main-head tags · flux-card · 4 Tab Inspector · suggest + hint
- [x] 真实 WebSocket 流式渲染通过 E2E 覆盖
- [x] 卡片交互 · 点击 metric「查看明细」→ `client.agent-event/drilldown` 出栈 · **无 emit 即 fail**
      (gate: `apps/chat-demo/tests/app.test.tsx` "§7.3 v02 emit gate" + `e2e/chat-interaction.spec.ts`)

## v03 Studio

- [x] grid `280px / 1fr / 320px` · 顶栏工具 · filter chips · 12 栅格 · 4 Tab 右栏 · 底栏 DSL
- [x] manifest.builderConfig / dataBindingSchema / layoutConstraints 驱动配置面板

## v04 Marketplace

- [x] Hero 搜索 · 分类侧栏 · feat 推荐 · 3 列 grid · 榜单

## v05 DevCenter

- [x] 220px 侧栏 · KPI · 折线 · 提交表 · timeline · 提交只读 Tab（替代 v06）

## v07 Component Detail

- [x] manifest / preview / props · 版本切换 · FluxUIRenderer preview

## v08 Plugin

- [x] Hero · cards/tools · 权限 · 安装 CTA

## v09 Docs

- [x] 左目录 · 中 Markdown · 右锚点

## v10 Observatory

- [x] 深色大屏 · session 指标 · 事件流 · traceId/seq

## v11 Low-code

- [x] 顶栏 52px · 4 列 grid · resize · 底栏 32px · 右栏 4 Tab
- [x] 页面标题、协作头像、场景包、组件预览、schema 导入导出

## v06 Review

- **本期不做** — 见 `plan/策划/原型开发1.md` §1.1

## 自动化证据

- `pnpm build`
- `pnpm test`
- `pnpm exec playwright test --project=flux-ui-web e2e/prototype-parity.spec.ts`
- `pnpm exec playwright test --project=flux-ui-web e2e/admin-prototype-parity.spec.ts`
- `PLAYWRIGHT_INSTALLED=1 pnpm exec playwright test --project=chat-demo e2e/chat-demo.spec.ts`
- `PLAYWRIGHT_INSTALLED=1 STUDIO_BASE_URL=... pnpm exec playwright test --project=chat-demo e2e/studio.spec.ts`
- `PLAYWRIGHT_INSTALLED=1 STUDIO_BIZ_BASE_URL=... pnpm exec playwright test --project=chat-demo e2e/studio-biz.spec.ts`
- `STUDIO_BASE_URL=... pnpm exec playwright test --project=flux-ui-web e2e/visual-parity.spec.ts`

## 视觉回归状态

已接入 Playwright 截图相似度检查：实际路由会与 `plan/hermes-flux-ui-prototypes/vXX.html` 在同一 viewport 下截图对比，并输出 `test-results/visual-parity/*-{app,prototype}.png`。

当前通过：

- v01 Landing
- v02 Chat
- v03 Studio
- v04 Marketplace
- v05 DevCenter
- v07 Component Detail
- v08 Plugin
- v09 Docs
- v10 Observatory
- v11 Low-code

当前仍需继续高保真回修：无。

备注：该 gate 使用压缩截图的 SSIM + 颜色直方图相似度，并取严格分与布局容忍分的较高值，作为原型漂移报警；它不是像素级截图锁定。

最近验证：

- `pnpm --dir apps/studio-biz test`
- `pnpm --dir apps/studio-biz build`
- `STUDIO_BIZ_BASE_URL=http://127.0.0.1:5177 pnpm exec playwright test --project=flux-ui-web e2e/visual-parity.spec.ts -g v11-lowcode`
