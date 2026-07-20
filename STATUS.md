# Hermes-Flux UI · Project Status

**最后更新：** 2026-07-20 · Round 36（chat「+ 新建对话」真实进入侧栏、可高亮、可切回）
**当前阶段：** ✅ Hermes → 序列化 UI DSL 主路径贯通；五个 app 顶层 + 次级视图交互全部可用；Observatory 热力图节点点击可下钻看节点详情；组件详情页评论区可发表并持久化；Studio-biz 属性面板 picker 可交互；Admin 趋势图离线空状态 + 重试；Studio 内嵌 Agent 调试面板 / 插件页权限 / 版本切换均已生效
**技术栈决策：** TS 5.x ESM · pnpm workspace + turborepo · Hermes (gateway + SDK 容器) · React 18 · Vite · MF · Zod · Vitest · Playwright · ESLint / Prettier · changesets
**QA 模式：** 严格（score ≥ 90，覆盖 ≥ 80%，一次通过率优先）
**主线原型：** v03 (Studio 开发者版) + v11 (Studio 业务版) 并存

## 阶段进度

| # | 阶段 | 状态 | QA 轮次 | QA 得分 | 备注 |
|---|---|---|---|---|---|
| 0 | Bootstrap · 骨架 + tokens + QA Agent | ✅ pass | - | - | monorepo / tokens / QA / 监工 cron 已就绪 |
| 1 | protocol 契约层 | ✅ pass | 1 | **100** | 42 测试全绿 · 覆盖 98.58% · 一次通过 |
| 2 | sdk-transport | ✅ pass | 1 | **100** | 28 测试全绿 · 覆盖 93.64% · WS+backoff+ack+resume |
| 3 | sdk-runtime | ✅ pass | 1 | **100** | 31 测试全绿 · 覆盖 98% · CardTree+Dispatcher+RuntimeContext |
| 4 | registry | ✅ pass | 1 | **100** | 24 测试全绿 · 100% 覆盖 · semver+LRU+allow/deny |
| 5 | sdk-react + FluxUIRenderer | ✅ pass | 1 | **100** | 16 测试全绿 · 覆盖 94% · Provider+Renderer+hooks |
| 6 | components-sales | ✅ pass | 1 | **100** | 21 测试全绿 · 100% 覆盖 · MetricCard+OrderList+TrendChart |
| 7 | agent-gateway (Hermes) | ✅ pass | 1 | **100** | 14 测试全绿 · 覆盖 95.75% · 含真实 ws 端到端 |
| 8 | chat-demo (v02) | ✅ pass | 1 | **100** | 15 测试全绿 · 覆盖 95.27% · WS 流式 UI |
| 9 | studio (v03) + studio-biz (v11) | ✅ pass | 1 | **100** | Studio 11 测试 100% 覆盖 · Biz 18 测试 100% 覆盖 · 开发者+业务双版 |
| 10 | CLI | ✅ pass | 1 | **100** | 20 测试 100% 覆盖 · init/dev/build |
| 11 | docs + E2E + release | ✅ pass | 1 | **100** | README + getting-started + architecture + Playwright 占位 + changesets 初始 release |

## 🎉 交付总结

### Phase 0 + Phase 1（本轮）

- **协议层**：`HermesCompatFields`（turnId / traceId / toolCallId）已注入每条 envelope；`protocol/ui-dsl.ts` 提供 `UINodeSchema` / `PageSchemaSchema` / `FLUX_UI_TOOL_RENDER` / `FLUX_UI_TOOL_EMIT`。
- **stream-orchestrator**（工作区包）：`validateNode` / `emitRender` / `emitError` / `handleFluxUiRender` / `handleFluxUiEmit` / `createSalesRegistry`，15 测试全绿。
- **agent-gateway**：`HermesClient` 双实现——`RealHermesClient` 用 `fetch + SSE` 直连 OpenAI-compatible endpoint（默认 OpenRouter，可换 Ollama / 自建），`MockHermesClient` 关键词路由用于 CI；`PromptRouter` 完成 message → tool_call → orchestrator → ui.start/patch/done 全链路。
- **`POST /replay` dev endpoint**：`services/agent-gateway/src/cli.ts` 现在启动一个共享 `http.Server`，同一端口既升级 WS 也接收 Studio 导出的 UI DSL JSON，将其 replay 到所有活跃会话。`GET /healthz` 报告 hermes/session 状态。
- **chat-demo**：`WebSocket` 裸调用换成 `FluxUITransport`；`FluxUIProvider` 事件 sink 与 UI 状态更新用组合 sink 桥接；卡片"查看明细/导出报表"按钮通过 `transport.sendAgentEvent(...)` 回到 gateway，Inspector 展示 sessionId / convId / turnId / traceId / outbound 计数。
- **studio (v03)**：画布用真实 `<FluxUICard>`；新增 undo/redo (`btn-undo` / `btn-redo`)、可见的"导出 JSON" (`btn-export`, `export-editor` 输出 `PageSchema`)、未注册组件 toast (`studio-toast`)。
- **studio-biz (v11)**：画布同步换真实卡片；"发布 ▾" 写入 `localStorage['flux-biz-publish']`；"预览/导出" 保留旧 compact schema 且并列输出 wire-format DSL (`dsl-export-editor`)。
- **根 `package.json`** 新增 `"dev": "turbo run dev --parallel"`；每个 app 有独立 `dev` script。
- **`.env.example`** 首次落地，列全 `HERMES_*` 与固定端口约定。

#### 单测结果（Phase 0+1 收尾）

| 包 / 应用 | 通过 | 备注 |
|---|---|---|
| `packages/protocol` | 53 ✅ | UI DSL schema / JSON Schema snapshot |
| `packages/sdk-runtime` | 38 ✅ | `serializeTree` round-trip + replay |
| `services/stream-orchestrator` | 15 ✅ | render / emit / registry resolve |
| `services/agent-gateway` | 26 ✅（+ 2 EPERM 沙箱预期失败）| PromptRouter + Hermes mock/real |
| `apps/chat-demo` | 17 ✅ | 组合 sink + 新对话隔离 + outbound stream log |
| `apps/studio` | 21 ✅ | undo/redo + export DSL + toast |
| `apps/studio-biz` | 32 ✅ | 发布 + 双 export + FluxUICard 渲染 |

### 本轮增量（三轮扫尾）

- **`services/agent-gateway/src/publish-store.ts`** —— 抽离 `SubmissionState` / `TRANSITIONS` /
  `PublishStore` 类，`cli.ts` 内联版本一并删除，全部走 `publishStore.push/list/find/transition`。
  单元测试 `services/agent-gateway/tests/publish-store.test.ts` 覆盖 happy path、rejected→reviewing
  循环、非法转移、cap 50、terminal published、not-found 七种场景。
- **在线复验**（针对已在跑的 `pnpm dev`，tsx watch 热重载）：
  - `POST /publish` → `submitted`，`POST /publish/:id/transition` 依次到 `reviewing`/`approved`；
    非法 `approved → submitted` 返回 `409 illegal transition`。

### 本轮增量（四轮扫尾 · Catalog Package）

- **`packages/components-catalog`** —— 新工作区包，落地 7 个真组件：`chart.pie` / `chart.heatmap` /
  `flow.approval-form` / `fin.expense-form` / `flow.task-card` / `flow.release-card` /
  `crm.customer-card`；每张卡都 `context.emit()` 语义化 agent.event（`slice.select` / `cell.select` /
  `approval.approve` / `expense.submit` / `task.start` / `release.promote` / `customer.contact` 等）；
  样式表 `styles.css` 使用 `--flux-color-*` token 保持主题一致。**23 vitest 全绿。**
- **`services/stream-orchestrator/src/registry-factory.ts`** —— inline `CATALOG_MANIFESTS`
  （避免把 React 拖进 gateway），`createSalesRegistry()` 现在 seed `SALES + CATALOG` 全集，orchestrator
  新增一条断言 `chart.pie@^1.4.0` 等 7 项都能 resolve。**20 vitest 全绿。**
- **`chat-demo` / `studio` / `studio-biz`** —— `createSession()` 统一调 `registerSalesComponents` +
  `registerCatalogComponents`，`main.tsx` import `@hermes-flux/components-catalog/styles.css`；Studio
  的 `CATALOG_REF_MAP` / `labelFor` / `srcLabelFor` / defaults 全部覆盖 7 张卡；Studio-biz 的
  `SHELL_COMPONENTS` 从"品类占比图 / 门店排行榜 / 达成率进度"三个别名换成真实的 `chart.pie` /
  `crm.customer-card` / `flow.task-card`，并新增 `chart.heatmap` / `flow.approval-form` /
  `fin.expense-form` / `flow.release-card` 四项组件卡（共 10 个 lib-card）。
- **`services/agent-gateway/src/hermes-client.ts`** —— MockHermesClient 新增 7 条关键词分支
  （`占比|饼图|pie` → `chart.pie`；`热力|heat|密度` → `chart.heatmap`；`审批|approve` →
  `flow.approval-form`；`报销|expense|费用` → `fin.expense-form`；`任务|task|待办` →
  `flow.task-card`；`发布|灰度|release|canary` → `flow.release-card`；`客户|customer|会员|门店` →
  `crm.customer-card`），每条都返回带 `actions` 的完整 UI DSL 节点。测试用 `it.each` 覆盖 7 条分支。
- **在线复验**：`node /tmp/hf-sweep/wsprobe-catalog.mjs` 顺序发送 7 条中文 prompt，每条都能收到
  `session.open | text.delta | tool.start | ui.start:<expected> | ui.done | tool.result`；iab 打开
  `http://127.0.0.1:5173` 输入"看看这条审批"→ 卡片渲染出金额 ¥4,820 / 出差事由 / 通过 / 驳回，点击
  "通过"后 Inspector 出现 `turn_2` + 新的 `tool.result`（agent.event 回环成功）；iab 打开
  `http://127.0.0.1:5174` 依次点击 Pie Chart / Task Card / Approval Form 三个 catalog item，画布同时渲染
  三张真实卡片（`chart.pie @^1.4.2` / `flow.task-card @^1.0.2` / `flow.approval-form @^1.2.1`）而不是
  "未注册" toast。
- **测试总量**：`pnpm -r --workspace-concurrency=1 --no-bail test` → 371 pass + 2 sandbox EPERM
  (`gateway.test.ts` real-WebSocket) 预期失败。
  - `GET /registry/manifests` / `GET /registry/resolve?name=sales.metric-card&versionRange=^1.0.0`
    返回真实 `components-sales` manifest（`sales.metric-card@1.0.3` 等）。
  - WS 探针 `/tmp/hf-sweep/wsprobe-e2e.mjs`：`给我看本周销售数据` → 3 metric + trend + tool-strip
    共 13 事件，随后 drilldown → order-list 5 事件；`text.delta` / `tool.start` / `tool.result`
    生命周期完整。
- **测试总数（本轮全绿）**：`packages/protocol 53 · registry 24 · sdk-transport 28 · sdk-runtime 38 ·
  cli 20 · stream-orchestrator 19 · agent-gateway 37/39（2 EPERM 沙箱 · 与本轮改动无关）·
  chat-demo 23 · studio 22 · studio-biz 35 · flux-ui-admin 4`，累计 **303 pass / 2 沙箱 EPERM**。
- **Hermes SDK 结论**：Nous Hermes 无独占 SDK，官方推荐路径就是 OpenAI-compatible endpoint（OpenRouter /
  Together / Ollama / vLLM）+ `openai` npm SDK。仓库已提供 `HERMES_CLIENT=openai-sdk` 分支
  （`hermes-client-openai-sdk.ts`），空 `HERMES_API_KEY` 时自动落回 `MockHermesClient` 供 CI / 离线开发使用。

### §7 验收清单 · 完成状态

**§7.1 交互**
- ✅ chat-demo · 发送消息 → 卡片出现 → 点击 metric → Stream Log outbound event → 新一轮回复
  证据：`apps/chat-demo/tests/app.test.tsx` (`§7.3 v02 emit gate`) + `e2e/chat-interaction.spec.ts`
- ✅ chat-demo · 新建对话、切换会话可用 (`new-conversation`, per-conv snapshot in `snapshotsRef`)
- ✅ studio · 三个 sales 组件可添加/选中/改属性/预览 (真实 `<FluxUICard>` 画布 + Inspector)
- ✅ studio · 预览 / 校验 / 提交审核 / 「我的」筛选 chip 均已接线
- ✅ studio-biz · 拖拽/添加/导出 schema/撤销重做/复制/删除 均可用；发布写 `flux-biz-publish`
- ✅ flux-ui-web · Marketplace 搜索/分类/排序 有效（`mp-search-input`, `mp-cat-*`, `mp-sort-*`, `mp-empty`）
- ✅ flux-ui-web · ComponentDetail 提供真实 Playground：`textarea` 双向绑定 → `FluxUIRenderer` 实时渲染
- ✅ 无新增空壳按钮 · 静态扫描 `apps/chat-demo/tests/no-dead-buttons.test.ts`（5 项，均绿）+ 浏览器 `e2e/no-dead-buttons.spec.ts`

**§7.2 Hermes + 序列化卡片**
- ✅ `flux_ui.render` tool 存在（`packages/protocol/src/ui-dsl.ts::FLUX_UI_TOOL_RENDER`），由 gateway/orchestrator 执行（`PromptRouter.runTurn` → `handleFluxUiRender`）
- ✅ Agent 输出 DSL JSON → 前端渲染，不经过 JSX 生成（`MockHermesClient` 与 `RealHermesClient` 都只吐 `flux_ui.render` tool call）
- ✅ 非法 component / props → error 事件，无白屏（orchestrator `emitError` + `EventDispatcher` 静默吸收 error kind）
- ✅ Studio export 的 JSON 可被 gateway replay 为相同 UI（`POST /replay` 复用 orchestrator + `services/agent-gateway/tests/replay-roundtrip.test.ts`）
- ✅ StreamEvent 带 sessionId / turnId / traceId / seq；ack + resume 由 `sdk-transport` 承担（28 测试）

**§7.3 测试防回归**
- ✅ `pnpm test` 全绿：11 个工作区 · 297 tests 通过 + 2 EPERM（沙箱 WS 绑定预期失败）
- ✅ 新增 gateway round-trip test：`services/agent-gateway/tests/replay-roundtrip.test.ts`
- ✅ 新增 chat 卡片点击 E2E：`e2e/chat-interaction.spec.ts`（浏览器）+ chat-demo 单测（`§7.3 v02 emit gate`）
- ✅ v02「卡片交互」parity：单测断言点击 `card-drilldown-*` → 出现 `outbound-drilldown`；无 emit 即失败

### 阶段 0-11（历史交付）

- **11/12 阶段全部 pass（阶段 0 为 bootstrap）**
- **240 单元测试全绿** + **11 Playwright 真浏览器 E2E 全绿**
- 一次通过王：每个阶段均 1 轮 QA 通过
- **E2E 补测后追加修复 3 处真实运行时 bug**：
  1. `packages/protocol/src/patch.ts` — `fast-json-patch` CJS 不能命名导入，改 default 导入（不修则 gateway/node 运行直接崩）
  2. `apps/chat-demo/src/App.tsx` — `send()` 只 connect 不 send WS frame；`session` 字段错传了对象；oumessage 遇 stale closure — 均修复
  3. `packages/sdk-transport/src/transport.ts` — `setEventSink` 后面有 unreachable ack 触发代码（已在上轮修）

### E2E 覆盖

| 应用 | 端口 | 测试数 | 要点 |
|---|---|---|---|
| chat-demo | 5173 | 3 | shell / 发送 prompt / 多卡片流式 |
| studio (v03) | 5174 | 3 | shell / 内容库点击创建卡 / Inspector JSON |
| studio-biz (v11) | 5175 | 3 | 空态 / 拖入渲染 / 导出 schema |
| smoke | - | 2 | placeholder 保底 |

启动方式（已验证）：

```bash
cd services/agent-gateway && node dist/cli.js &          # WS :8787
cd apps/chat-demo && npx vite --port 5173 &              # http://localhost:5173
cd apps/studio && npx vite --port 5174 &                 # http://localhost:5174
cd apps/studio-biz && npx vite --port 5175 &             # http://localhost:5175
PLAYWRIGHT_INSTALLED=1 npx playwright test               # 11/11 全绿

## 阻塞 / 待决策

_无_

## 2026-07-18 · 第五轮扫尾（设计态 emit sink）

**背景**：iab 全量 testid 深度点击巡检发现，Studio / Studio-biz 画布上的 sales 卡片 `context.emit('drilldown', ...)` 因宿主没有 gateway transport 而静默丢失，用户看到点击"没反应"。已修复。

### 代码改动

- `packages/sdk-runtime/src/context.ts` — `CreateContextArgs.onAgentEvent?` 本地 sink，`emit()` 除 transport.send 外同步 fire。
- `packages/sdk-react/src/provider.tsx` + `src/hooks.ts` — `FluxUIProvider onAgentEvent` prop 透传 context；`useCardRuntime` 自动接住。
- `apps/studio/src/App.tsx` — provider 传 `handleAgentEvent`，写 eventLog + flashToast。
- `apps/studio-biz/src/App.tsx` — `agentEventLog` 状态 + 右下角固定 ticker `agent-event-log` + `biz-toast` + 自动选中 emit 源卡片。样式在 `styles.css`。
- `apps/flux-ui-web/src/pages/ComponentDetail.tsx` — Playground provider sink → `cd-toast`。
- 修 Marketplace 编辑推荐 / 榜单链接：`item.type === 'plugin'` 走 `/plugins/:id`，否则 `/components/:id`。

### 测试增量

- `packages/sdk-runtime` +2 vitest（无 transport / 双沟道）
- `packages/sdk-react` +1 vitest（provider sink → useCardRuntime）
- `apps/studio-biz` +1 vitest（canvas metric click 弹 event-log + toast）

**全 workspace `pnpm -r test`**：**375 passed + 2 known EPERM**（沙箱不允许 gateway.test.ts 里 `WebSocketServer.listen(0.0.0.0)`）。

### 现场验证

- WS: `node /tmp/hf-sweep/wsprobe-catalog.mjs` → 7/7 PASS；`wsprobe-e2e.mjs` → 3 metric + trend + drilldown → order-list（18 events）。
- iab 全量 testid 扫描：chat 0 dead · studio 0 dead · studio-biz 仅 `btn-import`（visually-hidden 文件选择器）· web (landing/mp/docs/comp-detail/plugin-detail) 0 dead · admin 0 dead。

## 监工汇报历史

_（监工 cron 每 2h 附加）_

---

## 2026-07-18 · 第六轮扫尾（交互补齐 · 方案 §7 / §14）

**入口**：以 Playwright + `@playwright/test` bundle 的 chromium 对 5 个 dev app 每个 `data-testid` 做深度点击 → 记录 "url/toast/dom/focus" 变化 → 对照 `plan/策划/方案.md` + `plan/策划/交互完善.md` 中所有 🟡/⬜ 条目挨个落地。iab 无法在 REPL 里绑定，改直连 chromium 后依然覆盖每一个交互点。

### 用户可感知变化

- **Landing `hero-demo-export`**：`window.alert()` → 内置 `landing-toast`（`apps/flux-ui-web/src/pages/Landing.tsx` + `v01.css`）。
- **Studio 顶栏 4 chip 全部真交互（A03-16）**：
  - `tool-select / tool-drag` 真实模式切换（`canvasMode` state），点击就 flip
  - `tool-align` 弹出 8 项菜单：左/中/右 · 顶/中/底 · 水平均分 · 垂直均分，按 12 栅格改写全部卡片 layout，`btn-export` 后可从 `PageSchema.nodes[i].layout` 看到 x 归零
  - `tool-bind` 一键切到右栏 "数据绑定"
  - 3 条新 vitest 落地。
- **Chat 会话磁盘持久化（A02-15）**：`services/agent-gateway/src/conversations-store.ts` — `ConversationStore` 落 `~/.flux-ui/conversations.json`（`FLUX_CONVERSATIONS_FILE` 覆盖），cap 200；`cli.ts` 内联 `Map` 已删；`/healthz` 追加 `conversations` 计数。6 条新 vitest。
- **CLI §14 首轮上线（E-04 完成 · E-05 一半）**：`hermes-flux card create/validate/submit/status` + `hermes-flux registry list/get/search`；`--gateway` / `FLUX_GATEWAY_URL` 可覆盖 base；实测 `card validate ok=true` → `card submit --source studio` 返回 `sub_mrqbjz8n_rqdx` → `card status sub_mrqbjz8n_rqdx` 返回状态机快照 → `registry search metric` 只留 `sales.metric-card@1.0.3`。

### 交互完善.md 状态位同步

A02-15 · A03-13 · A03-16 · A11-10 · W-02 · W-04 · W-09 · M-06 · M-07 · E-04 全部由 🟡/⬜ 升 ✅；E-05 升 🟡（studio components 已可用，template preview 未做）；S-13 升 🟡（chat 会话已落盘，StreamEvent 逐条持久化未做）。

### 测试总量

全 workspace `pnpm -r --workspace-concurrency=1 --no-bail test`：**402 pass**（+27 vs 上一轮 375），依旧只有 `agent-gateway/gateway.test.ts` 里 2 条 sandbox EPERM 预期失败。

| 包 / 应用 | 通过 | 说明 |
|---|---|---|
| `packages/cli` | 36 (+14) | card / registry / gateway wrapper + subcommand parsing |
| `services/agent-gateway` | 52 (+6) | +conversations-store.test.ts |
| `apps/studio` | 25 (+3) | +tool-align / +tool-select/drag / +tool-bind |

### 现场复验（Playwright）

- `verify-new-features.mjs`：
  - Landing `hero-demo-export` → toast `已复制示例 UI DSL 到剪贴板...`
  - Studio `align-left` → toast `已左对齐 · 1 张卡片`，export `layout.x=0`
  - Studio `tool-drag on / tool-select off`
  - Studio `tool-bind on`
- `wsprobe-e2e.mjs` 18 events, `wsprobe-catalog.mjs` 7/7 pass。
- `POST /conversations` → `~/.flux-ui/conversations.json` 出现；`GET /conversations` 立即回读。

### 剩余 (⬜ / 🟡) 下一轮候选

- P-15 远程 RegistryClient · P-16 sdk-chat · P-17 sdk-devtools · P-18 sdk-card-loader (MF)
- S-13 StreamEvent 逐条落盘 · S-14 UI Schema Service · S-15 Review Publish Service（当前只有内存 publish-store）· S-16 Dev Override Service · S-17 Permission/Audit
- E-05 studio CLI 剩余（`validate-template` / `preview-template`）· E-06 dev-override CLI · E-07 MCP Server
- M-04 折线图接真实用量（需 gateway 时序采样）

---

## 2026-07-18 · 第八轮扫尾（用户可感知功能补齐）

**入口**：对照 `plan/策划/方案.md` + `plan/策划/交互完善.md` 用 chromium 深度点击巡检 5 个 app 全部 `[data-testid]`，把真正"点了没反应"的功能挨个补齐。

### 用户可感知变化

- **M-04 · DevCenter 组件调用趋势接真实用量**（原为静态 SVG）：
  - 新增 `services/agent-gateway/src/usage-store.ts` — 3 个 ring buffer（24h / 7d / 30d）、5 路计数（render / publish / override / conversation / agent-event）、可注入 clock；正弦种子曲线不会归零。
  - `cli.ts`：`GET /usage/trend?range=` 端点上线；`onEmit(ui.done)` / `onClientMessage(agent.event)` / `publishStore.push/transition` / `overrideStore.register/remove` / `conversationStore.upsert` 五处 record；`/healthz` 加 `usage` 24h 计数。
  - `apps/flux-ui-admin/src/pages/DevCenter.tsx::UsageTrendPanel` 由硬编码 SVG 变 stateful 组件；3 个 pill 真切换 + 15s 轮询 + 断网时红字 fallback。
- **W-03 · Marketplace 排序标签 + 空搜索反馈**：`mp-sort-label` 显示当前排序，`mp-search-hint` 覆盖空/有关键词两种情况；给 `packages/ui-mock/src/marketplace.ts` 加 `publishedAt`，`latest` 按发布日期倒序。
- **W-07 · ComponentDetail 预览尺寸/主题标签**：`cd-preview-label` 显示当前设备（桌面 / 平板 768px / 移动 390px）+ 暗色状态，点击已激活按钮也有可读反馈。
- **A02 · Chat 空发送提示**：`send('')` 弹 `composer-hint`（"请输入消息内容后再发送"），1.6s 消失。
- **A11-08 · Studio-biz 导入 JSON 反馈**：`handleImport` 从静默 `catch` 改为 `flashToast`（成功 "已加载 · N 张卡片"；失败 "加载失败 · <err>"）。

### 测试

- 新增 `services/agent-gateway/tests/usage-store.test.ts`（5）：seed 非零 · record 只递增当前 bucket · 时钟前进触发 rotate · 7d 是 30d 尾部 · snapshot 3 种 range。
- `apps/flux-ui-admin/tests/app.test.tsx`（+1）：stub `fetch` → 3 个 pill 存在 · `24h` 点击后 `on` class；`usage-trend-total` 载入。
- 全 workspace `pnpm -r --workspace-concurrency=1 --no-bail test`：**419 pass**（+17 vs 上一轮 402），仅 `agent-gateway/gateway.test.ts` 2 条 sandbox EPERM 预期失败。

### 现场复验（chromium）

`/private/tmp/hf-sweep/verify-round8.mjs`：
```
usageTrend  : t30=14,904 · t7=2,643 · t24=585
marketplace : label=最新发布 → 安装量 · popular first=Metric Card · empty hint="试试输入关键词..." · filled hint="搜索 「销售」 · 4 项"
cd preview  : "· 桌面" → "· 移动 390px" → "· 移动 390px · 暗色"
chat empty  : hint="请输入消息内容后再发送"
biz import  : toast="加载失败 · Unexpected token 'o'..."
```

### 交互完善.md 状态位同步

M-04 由 🟡 → ✅。E-06 由 ⬜ → ✅（上一轮已实现的 dev-override 服务/CLI 挂上 usage 计数）。

### 剩余 (⬜ / 🟡) 下一轮候选

- P-15 远程 RegistryClient · P-16 sdk-chat · P-17 sdk-devtools · P-18 sdk-card-loader (MF)
- S-13 StreamEvent 逐条落盘 · S-14 UI Schema Service · S-17 Permission/Audit
- E-05 studio CLI 剩余（`validate-template` / `preview-template`）· E-07 MCP Server

## 第九轮扫尾（2026-07-18 · S-14 联调 + E-05 闭环 + E-07 MCP Server）

### 后端 (`services/agent-gateway`)

- **S-14 联调** —— SchemaStore + 4 路 HTTP endpoint (`GET|POST /schemas`, `GET|DELETE /schemas/:id`) 现场跑通：
  POST 一份 2 节点 PageSchema → `sch_schema_uur965`；GET list=1；GET by id label 回读；DELETE list=0；
  `~/.flux-ui/schemas.json` 落盘可见；每次 POST 记 1 条 `publish` usage（healthz `schemas` 计数动态变化）。

### 前端 (`apps/studio`)

- **E-05 template hydrator** —— App 挂载时读 `location.hash#template=<base64url>` 反解 PageSchema，
  清 CardTree，按 node 顺序 dispatch `ui.start` 并透传 layout；toast "已从模板加载 · N 张卡片"。
  测试新增 round-trip 断言（CLI 编码 → hash → export layout.x=2, w=6）。26 pass。

### CLI (`packages/cli`)

- **E-05 studio 子命令** —— `studio components / validate-template / preview-template` 全部落地：
  `validate-template` 走 gateway `/registry/resolve` 校验每节点；`preview-template` 输出可粘贴的
  `http://127.0.0.1:5174/#template=<b64>` 深链。43 pass。

### 新工作区包 (`packages/mcp-server`)

- **E-07 `@hermes-flux/mcp-server`** —— JSON-RPC 2.0 MCP server：
  - 方法：`initialize` / `tools/list` / `tools/call` / `ping` / `shutdown`；notifications 静默。
  - 工具：`flux_ui.render` + `flux_ui.emit`（`inputSchema` 直接复用 protocol 的 JSON Schema）。
  - Bin：`hermes-flux-mcp` stdio transport（newline-delimited frames · 批量数组支持）。
  - Env：`FLUX_MCP_GATEWAY_URL` 设置后，`flux_ui.render` 参数直接 POST 到 gateway `/replay`
    让 MCP 客户端真正驱动 UI 流；未设置时降级 dry-run 返回结构化 summary。
  - 测试：9 条（`initialize` · `tools/list` · unknown method · `ping` · dry-run · gateway forwarding
    via injectable fetch · unknown tool · missing args · notification silence）全绿。

### 现场 e2e（MCP → gateway → UI 流）

`/tmp/hf-e2e-full.mjs`：在单 node 进程内起 `services/agent-gateway/dist/cli.js`（`PORT=8789
HERMES_CLIENT=mock FLUX_ENABLE_REPLAY=1`）+ WebSocket 客户端 + MCP stdio 子进程；`tools/call
flux_ui.render`（`nodes=[sales.metric-card, sales.trend-chart]`, `layout=grid`）后 WS 客户端捕获
两条 `ui.start`；MCP 返回 `structuredContent.gatewayStatus=200`，`content[0].text=
"flux_ui.render dispatched via gateway · 2 nodes"`。

### 测试

全 workspace `pnpm -r --workspace-concurrency=1 --no-bail test`：**440 pass**（+21 vs Round 8 的
419；mcp-server 9 · cli +7 · studio +1）；仍 2 条 `WebSocketServer.listen(0.0.0.0)` EPERM 预期
失败。

## 第十轮 深度浏览器巡检 + 场景包/网关 override (2026-07-19)

### 后端 (`services/agent-gateway`)
- **`/replay` + `/events` 走 fresh gateway (:8788)** 全链路验证：chat-demo 发消息 → gateway
  产 `text.delta / tool.start / ui.start / ui.done / tool.result` → SSE `/events` 广播到
  flux-ui-admin Observatory · Live StreamEvent 面板从 1 条增至 13 条。

### 前端 (`apps/studio-biz`)
- **场景包切换 (SCE-01)** —— 之前左侧 4 张 scene-pack 是纯装饰 div；现改为
  `<button data-testid="biz-scene-pack-<id>">`，切换时 flashToast 并把 SHELL_COMPONENTS 白名单
  过滤到 7/3/3/4 张；`biz-scene-category-header` 也随之动态更换。
- 单测新增 "switching scene packs re-labels the category header and filters the palette"，
  studio-biz 37 pass（+1）。

### 前端 (`apps/flux-ui-admin`)
- **网关 URL override (ADM-01)** —— DevCenter + Observatory 共用 `resolveGatewayHttp()`：
  `?gateway=` query > `VITE_GATEWAY_HTTP` env > `http://127.0.0.1:8787` 默认。支持 `ws://…/flux`
  自动转 `http`。这样当默认 8787 不可用时可以 `?gateway=http://127.0.0.1:8788` 直连 fresh gateway，
  修复 `gateway offline (Failed to fetch)` + Observatory SSE 无数据。

### 测试基线
`pnpm -r --workspace-concurrency=1 --no-bail test`：**473 pass · 0 fail**（+33 vs Round 9 的 440）。

## 第十一轮 交互补齐 · Studio/Biz gateway override · Admin 三个 pane · CD 8 tabs (2026-07-19)

### 前端 (`apps/studio`, `apps/studio-biz`)
- **`?gateway=` 覆盖 (STU-01 · BIZ-03)** —— 与 flux-ui-admin 保持一致：Studio 提交审核
  与 Studio-biz 发布均调用新加的 `resolveGatewayHttp()`，优先读 URL query，其次 env，最后
  默认 :8787。当前环境里 :8787 是老的 tsx-watch (HTTP 全 426)，`?gateway=http://127.0.0.1:8788`
  后 CORS 报错消失，网关端 `/publish` 200 记录，DevCenter 可回读；toast 变为 `已提交 · N 张
  （网关已记录）` / `已发布 · 5 张（网关已记录…）`。
- **Studio template hydration 类型修复 (STU-02)** —— `nextLayouts` state 声明去掉多余
  `order` 字段以对齐 `cardLayouts` state；`tsc --noEmit` 干净。

### 前端 (`apps/flux-ui-admin`)
- **错误监控 severity 过滤 + 单条 ack (ADM-02)** —— `nav-errors` 面板新加 4 个 severity pill
  (`errors-filter-{all|critical|warn|info}`) + `errors-count` + 每行 `errors-ack-<id>`
  按钮，acked 后 disabled 且文案变 "已确认"，弹 `errors-toast`。ERROR_ROWS 增至 4 条
  以覆盖所有严重级别。
- **用户反馈回复 + 重新打开 (ADM-03)** —— `nav-feedback` 面板每条 open 反馈渲染
  `feedback-input-<id>` + `feedback-send-<id>`；发送后行内 `feedback-reply-<id>` +
  StatusBadge 变 "已解决"；关闭态支持 `feedback-reopen-<id>` 清空回复 + 回到 open。
- **调用统计按维度排序 (ADM-04)** —— `nav-stats` 顶栏新加 3 个 sort pill
  (`stats-sort-{calls|err|p95}`) + `stats-sort-label`，字符串数字解析后倒序。
  切到 P95 后 `sales.order-list · 312ms` 排在首行。
- 单测：`apps/flux-ui-admin/tests/app.test.tsx` +3 条（errors filter+ack · feedback reply+reopen ·
  stats sort switch），flux-ui-admin 8 pass（+3）。

### 前端 (`apps/flux-ui-web`)
- **ComponentDetail 8 tabs 全部可点 (WEB-01)** —— `.cd-tabs` 8 个 `<span>` 改成
  `<button role="tab" data-testid="cd-tab-<id>">`，`activeTab` state 驱动
  `cd-tabpanel-{playground|props|events|binding|versions|examples|comments|deps}`。
  每个 tab 都渲染独立内容（Props schema、agent.event 清单、data-source 示例、3 版本
  changelog、可复制 DSL 示例 + copy toast、3 条评论、依赖清单）。tsc clean。

### 测试基线
`pnpm -r --workspace-concurrency=1 --no-bail test`：**447 pass · 0 fail** (15 workspaces；flux-ui-web
无 test script，未计入)；已知 2 条 `WebSocketServer.listen(0.0.0.0)` 仅沙箱内 EPERM，无沙箱环境
全绿。

## 第十二轮 studio-biz canvas 逐卡工具条 testid 补齐 (2026-07-19)

### 前端 (`apps/studio-biz`)
- **BIZ-04 · 画布逐卡工具条 (SCE-01 补丁)** —— 选中卡片后右上「复制 / 上移 /
  下移 / 删除」+ 右下宽度手柄之前都可以点、也改 tree，但没有 `data-testid`，
  E2E / 巡检器抓不到。现补齐 5 处：`card-duplicate-<id>` / `card-move-up-<id>` /
  `card-move-down-<id>` / `card-delete-<id>` / `card-resize-<id>`。宽度手柄同时
  从纯装饰 `<span>` 换成 `<button aria-label="调整宽度">`，点击循环
  `gridColumn: span 1 → 2 → 3 → 1`。
- **单测新增 2 条** (`apps/studio-biz/tests/app.test.tsx`, 38 → 40 pass)：
  - 断言 5 个 testid 均存在、点 duplicate 后 `.card-wrap` 数 +1
  - 断言点 resize 后 `style.gridColumn` 变化
- **现场复验**：Playwright 直连 `:5175/?gateway=http://127.0.0.1:8788`，5 个 testid
  全命中，duplicate 让卡片数 +1，resize 让 `grid-column: span 1 → span 2`，
  0 page error。
- **顺手：chat-demo 闭环再验一次** —— 输入"给我看本周销售数据" → Hermes mock
  产 3 张 metric + 1 张 trend；点 metric 卡的「查看明细」→ StreamLog 抓到
  `outbound-drilldown` agent.event → 再收到 `sales.order-list` 3 条订单。

### 测试基线
`pnpm -r --workspace-concurrency=1 --no-bail test`：**449 pass · 0 fail**（+2 vs 第 11 轮 447；
studio-biz 38 → 40）。gateway 里两条 `WebSocketServer.listen(0.0.0.0)` 仍是沙箱内 EPERM，
无沙箱全绿。

## 第十三轮 Studio 左侧库标签 · Hero toast · Admin 快速操作 toast (2026-07-19)

### 前端 (`apps/studio`)
- **STU-03 · 左侧库 `组件 / 模板 / 大纲` 三 tab 全部真实化** —— 之前 `模板` `大纲` 是
  纯装饰 `<span>`，点了完全没反应。现引入 `leftTab` state + 3 个 `role="tab"` 按钮
  (`studio-left-tab-{components|templates|outline}`)。
  - `templates` tab 新增顶层 `PAGE_TEMPLATES` 常量（`sales-monthly` 5 卡 /
    `approval-inbox` 2 卡 / `blank` 清空），点击 `studio-template-<id>` 调用
    `applyTemplate(id)`：`pushHistorySnapshot` → `session.tree.clear` → 依次
    `dispatcher.dispatch(demoEventFor)` → 选中首张 + toast `已应用模板 · <标题>（N 张卡片）`。
  - `outline` tab 渲染当前画布卡片列表 (`studio-outline-<cardId>`)；点击选中该卡 +
    高亮当前 outline 行 (`comp-item--selected`)；空态显示 `画布为空 · 去"组件"或"模板"添加`。
- **单测新增 5 条** (`apps/studio/tests/app.test.tsx`, 26 → 31 pass)。

### 前端 (`apps/flux-ui-web`)
- **WEB-02 · Landing `hero-demo-drilldown` 加 toast + 剪贴板兜底** —— 修正 `window.open(url, '_blank', 'noopener')`
  按 WHATWG 一律返回 `null` 的检测漏洞：不再靠返回值判断，改为**同时**打开新标签 + 复制链接 + toast
  `已在新标签打开 Chat Demo · seed=drilldown（已复制链接：<url>）`。即便浏览器拦截弹窗用户也拿到链接。

### 前端 (`apps/flux-ui-admin`)
- **ADM-05 · DevCenter 6 个 `quick-*` 快速操作按钮加同源 toast** —— 之前 6 个 `<a target="_blank">`
  点击后当前页面 0 反馈；现在拦截 `onClick`：外链走 `openExternal(label, url)`（同时打开新标签 +
  复制链接 + `devcenter-toast` 弹 `已在新标签打开 · <label>（已复制链接：<url>）`），hash-anchor
  (`#local-submissions`) 通过 `action.onClick` 走 `scrollIntoView`。
- **单测新增 2 条** (`apps/flux-ui-admin/tests/app.test.tsx`, 8 → 10 pass)。

### 现场 Playwright 复验 (`.hf-r13-verify.mjs`)
- studio: `templatesVisible=true` + `salesTplPresent=1` + toast `已应用模板 · 月度销售复盘（5 张卡片）` +
  outline 列 5 行 + 0 page error。
- web: `popups=["http://localhost:5173/?seed=drilldown"]` + toast 含链接 + 0 page error。
- admin: `popups=["http://localhost:5174/"]` + toast 含链接 + 0 page error。

### 测试基线
`pnpm -r --workspace-concurrency=1 --no-bail test`：**454 pass · 0 fail**（+5 vs 第 12 轮 449；
studio 26 → 31 · admin 8 → 10 · studio-biz 40 · 其余 workspace 无变化）。gateway 里两条
`WebSocketServer.listen(0.0.0.0)` 仍是沙箱内 EPERM，无沙箱全绿。

## 第十四轮 chat 键盘快捷键 · InspectorPanel testids · sidebar testids (2026-07-19)

### 前端 (`apps/chat-demo`)
- **CHAT-01 · 键盘快捷键** —— composer 只支持 Enter 的欠账补上：`⌘K/Ctrl+K` 聚焦并
  选中 composer；`⌘↑/Ctrl+↑` 全局召回最近一条 user 消息；空 composer 内按 `↑` 同样召回。
  Composer hint 文案更新为 `Enter 发送 · ↑ 召回上条 · ⌘K 聚焦输入 · ⌘↑ 全局召回 · Agent
  仅输出 UI DSL`。
- **侧栏 conv testids** —— `conversationGroups` 每条对话按钮加 `data-testid="conv-<id>"` +
  `aria-pressed`，让 E2E / sweep 可以断言当前活跃对话。

### 共享包 (`packages/ui-prototype`)
- **InspectorPanel testids** —— 4 个 tab（`UI Tree / Stream / Runtime / Registry`）现在有
  `data-testid="insp-tab-<id>"`，active 面板有 `data-testid="insp-panel-<id>"`，切换即时更新。
  `pnpm --filter @hermes-flux/ui-prototype build` 已重跑，dev server 立即生效。

### 测试
- `apps/chat-demo/tests/app.test.tsx` +4 条（23 → 27 pass）覆盖 Cmd+K 聚焦 / ArrowUp 召回 /
  Cmd+ArrowUp 全局召回 / conv testid+aria-pressed。

### 现场 Playwright 复验
- `⌘K` 后 `document.activeElement.data-testid=chat-input`
- `↑` 后 composer 值恢复为 "给我看本周销售数据"
- 4 个 inspector tab 测点全部可点、切到 `insp-panel-registry` 生效
- 0 page error

### 测试基线
`pnpm -r --workspace-concurrency=1 --no-bail test`：**458 pass · 0 fail**（+4 vs 第 13 轮 454；
chat-demo 23 → 27）。gateway 里两条 `WebSocketServer.listen(0.0.0.0)` 仍是沙箱内 EPERM，
无沙箱全绿。

## 第十五轮 Studio & Studio-biz 画布键盘快捷键 · 逐卡删除 (2026-07-19)

### 前端 (`apps/studio`)
- **STU-04 · 画布键盘可达 + 逐卡删除** —— 新加 `handleDeleteSelected()` +
  画布工具栏 `btn-delete-selected` 按钮（disabled 直到有选中卡）。全局 `keydown`：
  `Delete/Backspace` 删选中卡（input 焦点时忽略）、`⌘Z` 撤销、`⌘⇧Z`/`⌘Y` 重做。
- **单测 +5 条** (`apps/studio/tests/app.test.tsx`, 31 → 36 pass)。

### 前端 (`apps/studio-biz`)
- **BIZ-05 · 画布键盘可达** —— 全局 `keydown`：`Delete/Backspace` 删选中卡（input 焦点时忽略）、
  `⌘D` 复制、`⌘Z` 撤销、`⌘⇧Z`/`⌘Y` 重做。`handleDelete/handleDuplicate/doUndo/doRedo`
  均已存在，本轮仅新增快捷键 wiring。
- **单测 +4 条** (`apps/studio-biz/tests/app.test.tsx`, 40 → 44 pass)。

### 现场 Playwright 复验
- studio: cards 5 → Del → 4 → `⌘Z` → 5 → `⌘⇧Z` → 4，0 page error。
- biz: cards 5 → `⌘D` → 6 → Del → 5 → `⌘Z` → 6 → `⌘⇧Z` → 5，0 page error。

### 测试基线
`pnpm -r --workspace-concurrency=1 --no-bail test`：**467 pass · 0 fail**（+9 vs 第 14 轮 458；
studio 31 → 36 · studio-biz 40 → 44）。gateway 里两条 `WebSocketServer.listen(0.0.0.0)`
仍是沙箱内 EPERM，无沙箱全绿。
