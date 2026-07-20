/**
 * HermesClient · adapter to Nous Hermes via the OpenAI-compatible REST API.
 *
 * Hermes-3 / Hermes-4-Pro / Ollama-hosted variants all speak OpenAI Chat
 * Completions; we speak it back with plain fetch + SSE parsing so we don't
 * drag the full `openai` npm package into the workspace.
 *
 *   - text.delta comes from `choices[].delta.content`
 *   - tool_calls stream in chunks: arguments concatenate over deltas and
 *     finalize on `finish_reason === 'tool_calls'`
 *   - Missing `HERMES_API_KEY` → MockHermesClient (keyword routing) so CI +
 *     local dev remain green.
 */
import type { FluxUiToolDefinition } from '@hermes-flux/protocol';
import { OpenAiSdkHermesClient } from './hermes-client-openai-sdk.js';

export interface HermesChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface HermesToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface HermesChatRequest {
  messages: HermesChatMessage[];
  tools?: readonly FluxUiToolDefinition[];
  onDelta?: (text: string) => void;
  onToolCall?: (call: HermesToolCall) => Promise<void> | void;
  traceId?: string;
}

export interface HermesClient {
  chat(request: HermesChatRequest): Promise<void>;
  readonly kind: 'mock' | 'openai-compatible';
}

export interface RealHermesClientOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  temperature?: number;
  maxTokens?: number;
}

/** Live Hermes client: streams via SSE from an OpenAI-compatible endpoint. */
export class RealHermesClient implements HermesClient {
  readonly kind = 'openai-compatible' as const;
  private readonly fetchImpl: typeof fetch;
  constructor(private readonly opts: RealHermesClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? (globalThis.fetch as typeof fetch);
    if (!this.fetchImpl) {
      throw new Error('RealHermesClient requires a global fetch (Node 20+) or an explicit fetchImpl');
    }
  }

  async chat(request: HermesChatRequest): Promise<void> {
    const body = {
      model: this.opts.model,
      messages: request.messages,
      stream: true,
      ...(request.tools ? { tools: request.tools, tool_choice: 'auto' } : {}),
      ...(this.opts.temperature !== undefined ? { temperature: this.opts.temperature } : {}),
      ...(this.opts.maxTokens !== undefined ? { max_tokens: this.opts.maxTokens } : {}),
    };

    const res = await this.fetchImpl(`${this.opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.opts.apiKey}`,
        accept: 'text/event-stream',
        ...(request.traceId ? { 'x-request-id': request.traceId } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => '');
      throw new Error(`Hermes chat failed: ${res.status} ${text.slice(0, 200)}`);
    }

    const decoder = new TextDecoder();
    const reader = res.body.getReader();
    let buffer = '';
    const pendingCalls = new Map<number, { id?: string; name?: string; arguments: string }>();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex: number;
      // eslint-disable-next-line no-cond-assign
      while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
        const chunk = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        for (const line of chunk.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const data = trimmed.slice(5).trim();
          if (data === '[DONE]') continue;
          try {
            const json = JSON.parse(data) as {
              choices?: Array<{
                delta?: {
                  content?: string;
                  tool_calls?: Array<{
                    index: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }>;
                };
                finish_reason?: string | null;
              }>;
            };
            const choice = json.choices?.[0];
            if (!choice) continue;
            if (choice.delta?.content && request.onDelta) {
              request.onDelta(choice.delta.content);
            }
            if (choice.delta?.tool_calls) {
              for (const tc of choice.delta.tool_calls) {
                const prev = pendingCalls.get(tc.index) ?? { arguments: '' };
                if (tc.id) prev.id = tc.id;
                if (tc.function?.name) prev.name = tc.function.name;
                if (tc.function?.arguments) prev.arguments += tc.function.arguments;
                pendingCalls.set(tc.index, prev);
              }
            }
            if (choice.finish_reason === 'tool_calls' || choice.finish_reason === 'stop') {
              for (const call of pendingCalls.values()) {
                if (call.name && request.onToolCall) {
                  await request.onToolCall({
                    id: call.id ?? `call_${Math.random().toString(36).slice(2, 10)}`,
                    name: call.name,
                    arguments: call.arguments || '{}',
                  });
                }
              }
              pendingCalls.clear();
            }
          } catch {
            // ignore malformed SSE chunks
          }
        }
      }
    }
    for (const call of pendingCalls.values()) {
      if (call.name && request.onToolCall) {
        await request.onToolCall({
          id: call.id ?? `call_${Math.random().toString(36).slice(2, 10)}`,
          name: call.name,
          arguments: call.arguments || '{}',
        });
      }
    }
  }
}

/**
 * Deterministic keyword-routing client used when HERMES_API_KEY is unset.
 * Behaviour keys follow the plan doc:
 *
 *   销售/看板/本周/报表  → 3 metric cards + trend chart
 *   订单/明细           → order-list
 *   趋势               → trend chart
 *   drilldown          → order-list follow-up
 *   otherwise          → text delta only
 */
export class MockHermesClient implements HermesClient {
  readonly kind = 'mock' as const;

  async chat(request: HermesChatRequest): Promise<void> {
    const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
    const prompt = (lastUser?.content ?? '').toLowerCase();

    const emitDelta = (text: string): void => {
      request.onDelta?.(text);
    };
    const callTool = async (nodes: unknown[]): Promise<void> => {
      if (!request.onToolCall) return;
      await request.onToolCall({
        id: `call_mock_${Math.random().toString(36).slice(2, 8)}`,
        name: 'flux_ui.render',
        arguments: JSON.stringify({ nodes, layout: 'grid' }),
      });
    };
    const callEmit = async (args: { cardId?: string; name: string; payload?: Record<string, unknown> }): Promise<void> => {
      if (!request.onToolCall) return;
      await request.onToolCall({
        id: `call_mock_${Math.random().toString(36).slice(2, 8)}`,
        name: 'flux_ui.emit',
        arguments: JSON.stringify(args),
      });
    };

    // drilldown follow-up from the client emits `agent.event` messages that
    // prompt-router injects as user turns with a JSON marker.
    if (prompt.includes('drilldown')) {
      emitDelta('好的，正在加载订单明细…');
      await callTool([
        {
          id: `list_${Date.now()}`,
          component: 'sales.order-list',
          versionRange: '^1.0.0',
          props: buildOrderRows(),
          actions: [{ id: 'order.select', type: 'agent.event', label: '查看订单' }],
        },
      ]);
      return;
    }

    // "export" agent.event from cards — mock a Hermes response that
    // acknowledges the export instead of falling through to the dashboard
    // branch (which loops the sales cards). Real Hermes will produce this
    // via its own tooling; for the mock we just emit a delta so the user
    // sees an unambiguous ack.
    if (prompt.includes('export')) {
      emitDelta('已生成导出任务，报表将通过邮件发送给你（mock）。');
      return;
    }

    // Live metric refresh — exercises flux_ui.emit ui.patch on an existing
    // card so we can end-to-end verify the new dispatcher.
    if (/(刷新销售|更新指标|refresh metric|patch metric)/i.test(prompt)) {
      const cardId = readLatestMetricCardId(request.messages);
      if (cardId) {
        emitDelta('已刷新销售额。');
        await callEmit({
          cardId,
          name: 'ui.patch',
          payload: {
            patch: [
              // NB: sdk-runtime CardTree applies patches against card.props, so
              // paths are rooted at props (not the whole card node).
              { op: 'replace', path: '/value', value: `¥ ${(1.28 + Math.random() * 0.2).toFixed(2)}M` },
              { op: 'replace', path: '/delta', value: Number((15 + Math.random() * 8).toFixed(1)) },
            ],
          },
        });
        await callEmit({ cardId, name: 'ui.done', payload: {} });
      } else {
        emitDelta('还没有销售指标卡片，先说一句"给我看本周销售数据"吧。');
      }
      return;
    }

    if (/(销售|看板|本周|报表|kpi|dashboard)/.test(prompt)) {
      emitDelta('正在拉取本周销售数据…');
      await callTool([
        buildMetricNode('销售额', '¥ 1.28M', 18.2),
        buildMetricNode('订单数', '4,301', 6.1),
        buildMetricNode('客单价', '¥ 297.6', 11.4),
        buildTrendNode('本周销售趋势'),
      ]);
      emitDelta('本周整体上升，周五触及峰值。');
      return;
    }

    if (/(订单|明细|order)/.test(prompt)) {
      emitDelta('已获取最新订单：');
      await callTool([
        {
          id: `list_${Date.now()}`,
          component: 'sales.order-list',
          versionRange: '^1.0.0',
          props: buildOrderRows(),
        },
      ]);
      return;
    }

    if (/(趋势|trend|走势)/.test(prompt)) {
      emitDelta('近 30 日趋势如下：');
      await callTool([buildTrendNode('近 30 日销售趋势')]);
      return;
    }

    if (/(占比|饼图|pie|category)/i.test(prompt)) {
      emitDelta('给你按品类拆一下占比：');
      await callTool([buildPieNode()]);
      return;
    }

    if (/(热力|heat|密度)/i.test(prompt)) {
      emitDelta('这是门店 × 品类的销售热度：');
      await callTool([buildHeatmapNode()]);
      return;
    }

    if (/(审批|approve|approval)/i.test(prompt)) {
      emitDelta('待你审批的一条差旅报销：');
      await callTool([buildApprovalNode()]);
      return;
    }

    if (/(报销|expense|费用)/i.test(prompt)) {
      emitDelta('这是这次差旅的报销单，可以直接改行：');
      await callTool([buildExpenseNode()]);
      return;
    }

    if (/(任务|task|todo|待办)/i.test(prompt)) {
      emitDelta('给你一张任务卡：');
      await callTool([buildTaskNode()]);
      return;
    }

    if (/(发布|灰度|release|rollout|canary)/i.test(prompt)) {
      emitDelta('当前灰度状态：');
      await callTool([buildReleaseNode()]);
      return;
    }

    if (/(客户|customer|会员|门店)/i.test(prompt)) {
      emitDelta('这位客户的档案：');
      await callTool([buildCustomerNode()]);
      return;
    }

    emitDelta('已收到消息。想看销售看板、订单明细或近期趋势吗？');
  }
}

/**
 * Scan chat history for the most recent metric-card id the mock produced.
 * Assistant tool_call arguments carry the DSL nodes we emitted; picking
 * the last metric card lets the mock reference the card the user just saw.
 */
function readLatestMetricCardId(messages: HermesChatMessage[]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (!msg || msg.role !== 'assistant' || !msg.tool_calls) continue;
    for (const call of msg.tool_calls) {
      if (call.function.name !== 'flux_ui.render') continue;
      try {
        const parsed = JSON.parse(call.function.arguments) as {
          nodes?: Array<{ id?: string; component?: string }>;
        };
        const nodes = parsed.nodes ?? [];
        // Prefer the first metric card in this render batch (matches user
        // expectation: refresh "销售额" is the first metric emitted).
        for (const node of nodes) {
          if (node?.component === 'sales.metric-card' && typeof node.id === 'string') {
            return node.id;
          }
        }
      } catch {
        // ignore
      }
    }
  }
  return undefined;
}

function buildMetricNode(title: string, value: string, delta: number): Record<string, unknown> {
  return {
    id: `metric_${title}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'sales.metric-card',
    versionRange: '^1.0.0',
    props: { title, value, delta, trend: delta >= 0 ? 'up' : 'down' },
    actions: [{ id: 'drilldown', type: 'agent.event', label: '查看明细' }],
  };
}

function buildTrendNode(title: string): Record<string, unknown> {
  return {
    id: `trend_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'sales.trend-chart',
    versionRange: '^2.0.0',
    props: {
      title,
      points: [
        { x: 'Mon', y: 12 },
        { x: 'Tue', y: 18 },
        { x: 'Wed', y: 15 },
        { x: 'Thu', y: 22 },
        { x: 'Fri', y: 27 },
        { x: 'Sat', y: 19 },
        { x: 'Sun', y: 24 },
      ],
    },
  };
}

function buildOrderRows(): Record<string, unknown> {
  const orders = [
    { id: 'ORD-A01', customer: '上海徐汇店', amount: 268400, status: 'paid', createdAt: new Date().toISOString() },
    { id: 'ORD-A02', customer: '杭州西湖店', amount: 214600, status: 'paid', createdAt: new Date().toISOString() },
    { id: 'ORD-A03', customer: '南京鼓楼店', amount: 189300, status: 'pending', createdAt: new Date().toISOString() },
  ];
  return { rows: orders, orders, totalCount: orders.length };
}

function buildPieNode(): Record<string, unknown> {
  return {
    id: `pie_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'chart.pie',
    versionRange: '^1.4.0',
    props: {
      title: '品类占比',
      variant: 'donut',
      slices: [
        { label: '生鲜', value: 42 },
        { label: '日用', value: 26 },
        { label: '数码', value: 18 },
        { label: '服饰', value: 14 },
      ],
    },
    actions: [{ id: 'slice.select', type: 'agent.event', label: '钻取品类' }],
  };
}

function buildHeatmapNode(): Record<string, unknown> {
  return {
    id: `heatmap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'chart.heatmap',
    versionRange: '^0.9.0',
    props: {
      title: '门店 × 品类 · 销售热度',
      rows: ['徐汇', '西湖', '鼓楼'],
      cols: ['生鲜', '日用', '数码', '服饰'],
      cells: [
        { row: '徐汇', col: '生鲜', value: 82 },
        { row: '徐汇', col: '日用', value: 61 },
        { row: '徐汇', col: '数码', value: 44 },
        { row: '徐汇', col: '服饰', value: 30 },
        { row: '西湖', col: '生鲜', value: 74 },
        { row: '西湖', col: '日用', value: 55 },
        { row: '西湖', col: '数码', value: 66 },
        { row: '西湖', col: '服饰', value: 22 },
        { row: '鼓楼', col: '生鲜', value: 51 },
        { row: '鼓楼', col: '日用', value: 39 },
        { row: '鼓楼', col: '数码', value: 28 },
        { row: '鼓楼', col: '服饰', value: 47 },
      ],
    },
    actions: [{ id: 'cell.select', type: 'agent.event', label: '查看单元' }],
  };
}

function buildApprovalNode(): Record<string, unknown> {
  return {
    id: `appr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'flow.approval-form',
    versionRange: '^1.2.0',
    props: {
      title: '差旅报销审批',
      applicant: '张三 · 华东大区',
      amount: 4820,
      status: 'pending',
      allowComment: true,
      fields: [
        { key: 'trip', label: '出差事由', value: '客户拜访 · 上海徐汇' },
        { key: 'date', label: '出差时间', value: '2026-07-14 ~ 2026-07-16' },
      ],
    },
    actions: [
      { id: 'approval.approve', type: 'agent.event', label: '通过' },
      { id: 'approval.reject', type: 'agent.event', label: '驳回' },
    ],
  };
}

function buildExpenseNode(): Record<string, unknown> {
  return {
    id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'fin.expense-form',
    versionRange: '^1.0.0',
    props: {
      title: '差旅报销',
      currency: '¥',
      submitLabel: '提交报销',
      lines: [
        { id: 'exp-1', category: '交通', amount: 820, note: '高铁往返' },
        { id: 'exp-2', category: '住宿', amount: 1680, note: '2 晚' },
        { id: 'exp-3', category: '餐饮', amount: 320 },
      ],
    },
    actions: [{ id: 'expense.submit', type: 'agent.event', label: '提交' }],
  };
}

function buildTaskNode(): Record<string, unknown> {
  return {
    id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'flow.task-card',
    versionRange: '^1.0.0',
    props: {
      title: '完成 Q3 客户走访',
      assignee: '李四',
      dueDate: '2026-07-28',
      priority: 'high',
      status: 'doing',
      progress: 40,
    },
    actions: [
      { id: 'task.start', type: 'agent.event', label: '开始' },
      { id: 'task.complete', type: 'agent.event', label: '完成' },
    ],
  };
}

function buildReleaseNode(): Record<string, unknown> {
  return {
    id: `rel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'flow.release-card',
    versionRange: '^0.8.0',
    props: {
      title: 'Web 前端 v2.4.0',
      version: 'v2.4.0',
      env: 'canary',
      status: 'in-progress',
      progress: 35,
      changelog: ['新增审批表单卡片', '订单列表下钻优化', '热力图组件登记'],
    },
    actions: [
      { id: 'release.promote', type: 'agent.event', label: '推进' },
      { id: 'release.rollback', type: 'agent.event', label: '回滚' },
    ],
  };
}

function buildCustomerNode(): Record<string, unknown> {
  return {
    id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    component: 'crm.customer-card',
    versionRange: '^1.0.0',
    props: {
      name: '王五 · 上海徐汇店',
      region: '华东 · 上海',
      tier: 'gold',
      lifetime: 268400,
      lastOrderAt: '2026-07-17',
      tags: ['高价值', 'VIP', '本周活跃'],
    },
    actions: [
      { id: 'customer.open', type: 'agent.event', label: '打开档案' },
      { id: 'customer.contact', type: 'agent.event', label: '联系' },
    ],
  };
}

/**
 * Pick the client to use given the process env. Called from cli.ts.
 */
export function createHermesClientFromEnv(env: NodeJS.ProcessEnv = process.env): HermesClient {
  const forced = (env['HERMES_CLIENT'] ?? '').toLowerCase();
  const apiKey = env['HERMES_API_KEY'];
  if (forced === 'mock' || (!apiKey && forced !== 'real')) {
    return new MockHermesClient();
  }
  const baseUrl = env['HERMES_BASE_URL'] ?? 'https://openrouter.ai/api/v1';
  const model = env['HERMES_MODEL'] ?? 'nousresearch/hermes-3-llama-3.1-70b';
  if (!apiKey) throw new Error('HERMES_API_KEY is required to use a real Hermes endpoint');
  if (forced === 'openai' || forced === 'openai-sdk') {
    // The adapter statically imports our local file; the `openai` npm
    // package itself is only touched inside `chat()` via dynamic import, so
    // this branch only errors if the SDK is actually invoked without being
    // installed.
    return new OpenAiSdkHermesClient({ baseUrl, apiKey, model });
  }
  return new RealHermesClient({ baseUrl, apiKey, model });
}
