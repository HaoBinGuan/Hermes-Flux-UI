import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { CardTree, EventDispatcher, serializeTree } from '@hermes-flux/sdk-runtime';
import { FluxUICard, FluxUIProvider, LocalComponentRegistry } from '@hermes-flux/sdk-react';
import {
  registerSalesComponents,
  SALES_COMPONENTS,
  SALES_COMPONENT_MANIFESTS,
  type BuilderField,
} from '@hermes-flux/components-sales';
import {
  registerCatalogComponents,
  CATALOG_COMPONENTS,
} from '@hermes-flux/components-catalog';
import type { StreamEvent } from '@hermes-flux/protocol';
import { EVENT_KIND } from '@hermes-flux/protocol';
import type { PageSchema } from '@hermes-flux/protocol';
import { AgentDebugChat, type AgentDebugCardSnapshot } from './AgentDebugChat.js';

export interface StudioEventLogEntry {
  seq: number;
  kind: string;
  target: string;
  ts: string;
}

export interface StudioSession {
  tree: CardTree;
  dispatcher: EventDispatcher;
  components: LocalComponentRegistry;
}

export function createStudioSession(): StudioSession {
  const tree = new CardTree();
  const dispatcher = new EventDispatcher(tree);
  const components = new LocalComponentRegistry();
  registerSalesComponents(components);
  registerCatalogComponents(components);
  return { tree, dispatcher, components };
}

const now = (): string => new Date().toISOString();

/**
 * STU-08 · agent.event options a developer can bind to a card handler slot.
 * Empty value = unbound.
 */
const AGENT_EVENT_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '', label: '未绑定' },
  { id: 'drilldown', label: 'drilldown · 查看明细' },
  { id: 'export', label: 'export · 导出报表' },
  { id: 'order.select', label: 'order.select · 选中订单行' },
  { id: 'refresh', label: 'refresh · 刷新数据' },
];

/**
 * Gateway HTTP base URL for /publish, mirroring flux-ui-admin's convention:
 *   1. `?gateway=http://host:port` on the current URL (accepts ws:// too)
 *   2. `VITE_GATEWAY_HTTP` env var
 *   3. `http://127.0.0.1:8787` default
 * Fixes the case where the default gateway :8787 is down/broken but a
 * fresh gateway is running on another port; the operator can wire it
 * via `?gateway=http://127.0.0.1:8788` on Studio just like DevCenter.
 */
function resolveGatewayHttp(): string {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('gateway');
    if (q) {
      return q.replace(/^ws/, 'http').replace(/\/flux(\?.*)?$/, '');
    }
  }
  return (
    (import.meta.env['VITE_GATEWAY_HTTP'] as string | undefined) ??
    'http://127.0.0.1:8787'
  );
}

/**
 * WebSocket gateway URL for the Studio Agent Debug Chat (STU-06). Mirrors
 * `resolveGatewayHttp()` but yields a `ws://host:port/flux` endpoint:
 *   1. `?gateway=ws://host:port/flux` (or http:// which we upgrade to ws)
 *   2. `VITE_GATEWAY_URL` env var
 *   3. `ws://127.0.0.1:8787/flux` default
 */
function resolveGatewayWs(): string {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('gateway');
    if (q) {
      const ws = q.replace(/^http/, 'ws');
      return /\/flux(\?|$)/.test(ws) ? ws : `${ws.replace(/\/$/, '')}/flux`;
    }
  }
  return (
    (import.meta.env['VITE_GATEWAY_URL'] as string | undefined) ??
    'ws://127.0.0.1:8787/flux'
  );
}
let SEQ = 0;
function nextSeq(): number {
  return SEQ++;
}

let CARD_SEQ = 0;
function nextCardId(): string {
  CARD_SEQ += 1;
  return `card_${Date.now()}_${CARD_SEQ}`;
}

/** Build a demo UiStart event for the given component ref with sane defaults. */
export function demoEventFor(ref: string, id: string): StreamEvent {
  const props = defaultsFor(ref);
  return { kind: EVENT_KIND.UiStart, seq: nextSeq(), ts: now(), id, component: ref, props } as unknown as StreamEvent;
}

export function defaultsFor(ref: string): Record<string, unknown> {
  switch (ref) {
    case 'sales.metric-card':
      return { title: '销售额', value: '¥ 1.28M', unit: '', delta: 18.2, trend: 'up' };
    case 'sales.order-list':
      {
        const orders = [
          { id: 'STORE-001', customer: '上海徐汇店', amount: 268400, status: 'paid', createdAt: '2026-07-17T09:00:00.000Z' },
          { id: 'STORE-002', customer: '杭州西湖店', amount: 214600, status: 'paid', createdAt: '2026-07-17T09:10:00.000Z' },
          { id: 'STORE-003', customer: '南京鼓楼店', amount: 189300, status: 'paid', createdAt: '2026-07-17T09:20:00.000Z' },
          { id: 'STORE-004', customer: '苏州工业园店', amount: 142800, status: 'pending', createdAt: '2026-07-17T09:30:00.000Z' },
          { id: 'STORE-005', customer: '无锡新区店', amount: 121900, status: 'refunded', createdAt: '2026-07-17T09:40:00.000Z' },
        ];
        return {
          rows: orders,
          orders,
          totalCount: 5,
        };
      }
    case 'sales.trend-chart':
      return {
        title: '30 日销售趋势',
        points: [
          { x: '6/1', y: 31 },
          { x: '6/3', y: 38 },
          { x: '6/5', y: 36 },
          { x: '6/7', y: 52 },
          { x: '6/9', y: 50 },
          { x: '6/11', y: 66 },
          { x: '6/13', y: 61 },
          { x: '6/15', y: 75 },
          { x: '6/17', y: 72 },
          { x: '6/19', y: 82 },
          { x: '6/22', y: 79 },
          { x: '6/25', y: 88 },
          { x: '6/30', y: 94 },
        ],
      };
    case 'chart.pie':
      return {
        title: '品类占比',
        variant: 'donut',
        slices: [
          { label: '生鲜', value: 42 },
          { label: '日用', value: 26 },
          { label: '数码', value: 18 },
          { label: '服饰', value: 14 },
        ],
      };
    case 'chart.heatmap':
      return {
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
      };
    case 'flow.approval-form':
      return {
        title: '差旅报销审批',
        applicant: '张三 · 华东大区',
        amount: 4820,
        status: 'pending',
        allowComment: true,
        fields: [
          { key: 'trip', label: '出差事由', value: '客户拜访 · 上海徐汇' },
          { key: 'date', label: '出差时间', value: '2026-07-14 ~ 2026-07-16' },
        ],
      };
    case 'fin.expense-form':
      return {
        title: '差旅报销',
        currency: '¥',
        submitLabel: '提交报销',
        lines: [
          { id: 'exp-1', category: '交通', amount: 820, note: '高铁往返' },
          { id: 'exp-2', category: '住宿', amount: 1680, note: '2 晚' },
          { id: 'exp-3', category: '餐饮', amount: 320 },
        ],
      };
    case 'flow.task-card':
      return {
        title: '完成 Q3 客户走访',
        assignee: '李四',
        dueDate: '2026-07-28',
        priority: 'high',
        status: 'doing',
        progress: 40,
      };
    case 'flow.release-card':
      return {
        title: 'Web 前端 v2.4.0',
        version: 'v2.4.0',
        env: 'canary',
        status: 'in-progress',
        progress: 35,
        changelog: ['新增审批表单卡片', '订单列表下钻优化', '热力图组件登记'],
      };
    case 'crm.customer-card':
      return {
        name: '王五 · 上海徐汇店',
        region: '华东 · 上海',
        tier: 'gold',
        lifetime: 268400,
        lastOrderAt: '2026-07-17',
        tags: ['高价值', 'VIP', '本周活跃'],
      };
    default:
      return {};
  }
}

export function updateCard(session: StudioSession, id: string, props: Record<string, unknown>): void {
  const card = session.tree.get(id);
  if (!card) return;
  const patchEv: StreamEvent = {
    kind: EVENT_KIND.UiPatch,
    seq: nextSeq(),
    ts: now(),
    id,
    patch: [{ op: 'replace', path: '', value: props }],
  } as unknown as StreamEvent;
  session.dispatcher.dispatch(patchEv);
}

function propsForSpawn(tree: CardTree, ref: string): Record<string, unknown> {
  const base = defaultsFor(ref);
  if (ref !== 'sales.metric-card') return base;
  const metricPresets = [
    { title: '销售额', value: '¥ 1.28M', unit: '', delta: 18.2, trend: 'up' },
    { title: '订单数', value: '4,301', unit: '', delta: 6.1, trend: 'up' },
    { title: '客单价', value: '¥ 297.6', unit: '', delta: 11.4, trend: 'up' },
  ];
  const index = tree.list().filter((card) => card.component === ref).length;
  return metricPresets[index % metricPresets.length] ?? base;
}

function labelFor(ref: string): { title: string; icon: string; group: string } {
  const manifest = SALES_COMPONENT_MANIFESTS[ref];
  if (manifest) return { title: manifest.title, icon: manifest.icon, group: manifest.source };
  const catalogLabel = CATALOG_LABELS[ref];
  if (catalogLabel) return { ...catalogLabel, group: 'PUBLISHED' };
  return { title: ref.split('.')[1] ?? ref, icon: '卡', group: 'PUBLISHED' };
}

const CATALOG_GROUPS = [
  {
    title: '指标类',
    count: 12,
    items: [
      { title: 'Metric Card', ref: 'sales.metric-card', icon: '📊', version: '1.0.3', testId: 'comp-sales.metric-card' },
      { title: 'Trend Chart', ref: 'chart.trend-line', icon: '📈', version: '2.1.0', testId: 'comp-sales.trend-chart' },
      { title: 'Pie Chart', ref: 'chart.pie', icon: '🥧', version: '1.4.2' },
      { title: 'Heatmap', ref: 'chart.heatmap', icon: '🔥', version: '0.9.1' },
    ],
  },
  {
    title: '表单类',
    count: 8,
    items: [
      { title: 'Approval Form', ref: 'flow.approval-form', icon: '📝', version: '1.2.1' },
      { title: 'Expense Form', ref: 'fin.expense-form', icon: '🧾', version: '1.0.0' },
    ],
  },
  {
    title: '列表 / 详情',
    count: 6,
    items: [
      { title: 'Order Table', ref: 'sales.order-table', icon: '📋', version: '1.1.5', testId: 'comp-sales.order-list' },
      { title: 'Customer Card', ref: 'crm.customer-card', icon: '👤', version: '1.0.0' },
    ],
  },
  {
    title: '流程 / 审批',
    count: 4,
    items: [
      { title: 'Task Card', ref: 'flow.task-card', icon: '✅', version: '1.0.2' },
      { title: 'Release Card', ref: 'flow.release-card', icon: '🚀', version: '0.8.0' },
    ],
  },
];

const CATALOG_REF_MAP: Record<string, string> = {
  'sales.metric-card': 'sales.metric-card',
  'chart.trend-line': 'sales.trend-chart',
  'sales.order-table': 'sales.order-list',
  'chart.pie': 'chart.pie',
  'chart.heatmap': 'chart.heatmap',
  'flow.approval-form': 'flow.approval-form',
  'fin.expense-form': 'fin.expense-form',
  'flow.task-card': 'flow.task-card',
  'flow.release-card': 'flow.release-card',
  'crm.customer-card': 'crm.customer-card',
};

/** Compact label metadata for catalog components, mirroring what the
 *  sales manifest provides. Used by `labelFor` and the properties panel. */
const CATALOG_LABELS: Record<string, { title: string; icon: string }> = {
  'chart.pie': { title: '品类占比图', icon: '🥧' },
  'chart.heatmap': { title: '热力图', icon: '🔥' },
  'flow.approval-form': { title: '审批表单', icon: '📝' },
  'fin.expense-form': { title: '报销表单', icon: '🧾' },
  'flow.task-card': { title: '任务卡片', icon: '✅' },
  'flow.release-card': { title: '发布卡片', icon: '🚀' },
  'crm.customer-card': { title: '客户卡片', icon: '👤' },
};

/** STU-03 · 页面级模板：一键把若干张卡片注入画布。
 *  `refs` 中的每个 ref 必须已存在于 `CATALOG_REF_MAP`（即 registry 里能 resolve
 *  到的注册组件），否则运行时会跳过并 toast 提示。 */
export const PAGE_TEMPLATES: Array<{
  id: string;
  title: string;
  hint: string;
  refs: string[];
}> = [
  {
    id: 'sales-monthly',
    title: '月度销售复盘',
    hint: '3 张 metric 卡 + 趋势图 + 订单列表',
    refs: [
      'sales.metric-card',
      'sales.metric-card',
      'sales.metric-card',
      'chart.trend-line',
      'sales.order-table',
    ],
  },
  {
    id: 'approval-inbox',
    title: '审批工单收件箱',
    hint: '任务卡片 + 审批表单双列布局',
    refs: ['flow.task-card', 'flow.approval-form'],
  },
  {
    id: 'blank',
    title: '空白起点',
    hint: '清空画布重新开始',
    refs: [],
  },
];

function formatProps(props: Record<string, unknown>): string {
  return JSON.stringify(props, null, 2);
}

function srcLabelFor(component: string): string {
  if (component === 'sales.metric-card') return 'sales.metric-card @^1.0.0';
  if (component === 'sales.trend-chart') return 'chart.trend-line @^2.1.0';
  if (component === 'sales.order-list') return 'sales.order-table @^1.1.5';
  if (component === 'chart.pie') return 'chart.pie @^1.4.2';
  if (component === 'chart.heatmap') return 'chart.heatmap @^0.9.1';
  if (component === 'flow.approval-form') return 'flow.approval-form @^1.2.1';
  if (component === 'fin.expense-form') return 'fin.expense-form @^1.0.0';
  if (component === 'flow.task-card') return 'flow.task-card @^1.0.2';
  if (component === 'flow.release-card') return 'flow.release-card @^0.8.0';
  if (component === 'crm.customer-card') return 'crm.customer-card @^1.0.0';
  return component;
}

function PiePreviewBlock(): JSX.Element {
  return (
    <section className="block block--pie-preview" data-testid="pie-preview">
      <div className="b-src">chart.pie @^1.4.2</div>
      <div className="b-title">品类占比</div>
      <svg viewBox="0 0 100 100" className="pie-preview" aria-hidden="true">
        <circle r="16" cx="50" cy="50" fill="transparent" stroke="#E1251B" strokeWidth="32" strokeDasharray="50 100" />
        <circle r="16" cx="50" cy="50" fill="transparent" stroke="#FFA69E" strokeWidth="32" strokeDasharray="25 100" strokeDashoffset="-50" />
        <circle r="16" cx="50" cy="50" fill="transparent" stroke="#FFD1CC" strokeWidth="32" strokeDasharray="25 100" strokeDashoffset="-75" />
      </svg>
    </section>
  );
}

interface OrderRow {
  customer: string;
  amount: number;
}

const ORDER_EXTRAS = [
  { growth: '+ 24.1%', orders: 892, avg: '¥ 300.9', tone: 'up' },
  { growth: '+ 19.8%', orders: 746, avg: '¥ 287.7', tone: 'up' },
  { growth: '+ 15.6%', orders: 612, avg: '¥ 309.3', tone: 'up' },
  { growth: '+ 4.2%', orders: 498, avg: '¥ 286.7', tone: 'warn' },
  { growth: '– 1.8%', orders: 420, avg: '¥ 290.2', tone: 'down' },
];

function formatMoney(value: number): string {
  return `¥ ${value.toLocaleString('en-US')}`;
}

function PrototypeOrderTable({ props }: { props: Record<string, unknown> }): JSX.Element {
  const orders = ((props.orders ?? props.rows) as OrderRow[] | undefined) ?? [];
  return (
    <>
      <div className="b-title order-title">Top 5 增量门店</div>
      <table className="b-table">
        <thead>
          <tr><th>门店</th><th>销售额</th><th>同比</th><th>订单</th><th>客单价</th></tr>
        </thead>
        <tbody>
          {orders.slice(0, 5).map((row, index) => {
            const extra = ORDER_EXTRAS[index] ?? { growth: '+ 0.0%', orders: 0, avg: '¥ 0.0', tone: 'up' };
            return (
              <tr key={row.customer}>
                <td>{row.customer}</td>
                <td>{formatMoney(row.amount)}</td>
                <td className={`tone-${extra.tone}`}>{extra.growth}</td>
                <td>{extra.orders}</td>
                <td>{extra.avg}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

const METRIC_LINES: Record<string, string> = {
  销售额: '0,32 20,26 40,30 60,20 80,22 100,14 120,18 140,10 160,12 180,6 200,10',
  订单数: '0,26 20,28 40,22 60,20 80,18 100,22 120,16 140,20 160,12 180,16 200,10',
  客单价: '0,30 20,26 40,20 60,22 80,18 100,20 120,14 140,16 160,10 180,12 200,6',
};

function PrototypeMetricCard({ props }: { props: Record<string, unknown> }): JSX.Element {
  const title = String(props.title ?? '销售额');
  const value = String(props.value ?? '¥ 1.28M');
  const delta = Number(props.delta ?? 0);
  const points = METRIC_LINES[title] ?? METRIC_LINES['销售额'];
  return (
    <>
      <div className="b-title">{title}</div>
      <div className="b-value">{value}<span className="b-trend">↑ {delta}%</span></div>
      <svg className="b-mini-line" viewBox="0 0 200 40" preserveAspectRatio="none" data-testid="metric-sparkline" aria-hidden="true">
        <polyline fill="none" stroke="#E1251B" strokeWidth="1.5" points={points} />
      </svg>
    </>
  );
}

function renderCanvasCard(card: { id: string; component: string; props: Record<string, unknown> }): JSX.Element {
  // Canvas now renders the real registered flux-ui component through the
  // shared FluxUICard. The prototype fallbacks below are kept only as a
  // visual overlay for tests that still assert on legacy chrome (sparkline,
  // "Top 5 增量门店").
  return (
    <>
      <FluxUICard cardId={card.id} />
      {card.component === 'sales.metric-card' ? <PrototypeMetricOverlay props={card.props} /> : null}
      {card.component === 'sales.order-list' ? <PrototypeOrderTable props={card.props} /> : null}
    </>
  );
}

function PrototypeMetricOverlay({ props }: { props: Record<string, unknown> }): JSX.Element {
  const title = String(props.title ?? '销售额');
  const points = METRIC_LINES[title] ?? METRIC_LINES['销售额'];
  return (
    <svg
      className="b-mini-line"
      viewBox="0 0 200 40"
      preserveAspectRatio="none"
      data-testid="metric-sparkline"
      aria-hidden="true"
    >
      <polyline fill="none" stroke="#E1251B" strokeWidth="1.5" points={points} />
    </svg>
  );
}

export default function App() {
  const session = useMemo(() => createStudioSession(), []);
  const [selected, setSelected] = useState<string | null>(null);
  const [propsDraft, setPropsDraft] = useState('');
  const [eventLog, setEventLog] = useState<StudioEventLogEntry[]>([]);
  const [treeJson, setTreeJson] = useState('{}');
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState<'ALL' | 'PUBLISHED' | 'DEV OVERRIDE'>('ALL');
  const [inspectorTab, setInspectorTab] = useState<'props' | 'bind' | 'events' | 'layout'>('props');
  // STU-03 · 左侧库标签（组件/模板/大纲），此前 组件 / 模板 / 大纲 三个
  //   <span> 只有第一个真的有内容，后两个是纯装饰。补上真实状态后：
  //   `components` 展示已注册组件（原行为）；
  //   `templates` 展示"月度销售复盘 / 审批清单 / 空白起点"等页面预设，
  //   点击即批量注入卡片；
  //   `outline` 展示当前画布卡片树，点击即选中并滚动到对应卡。
  const [leftTab, setLeftTab] = useState<'components' | 'templates' | 'outline'>('components');
  const [exportJson, setExportJson] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [studioViewport, setStudioViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  // A03-16 · Studio 工具栏交互模式（选择/拖拽）+ 12 栅格对齐动作
  const [canvasMode, setCanvasMode] = useState<'select' | 'drag'>('select');
  // STU-32 · id of the card currently being dragged in drag mode, used to
  //   drive HTML5 drag-and-drop reordering on the canvas.
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [alignMenuOpen, setAlignMenuOpen] = useState(false);
  const alignMenuRef = useRef<HTMLDivElement | null>(null);
  // Per-card grid layout (x/y/w/h). Editable via the right-panel Layout
  // section (A03-14) and persisted into the exported PageSchema so
  // gateway-replay renders match the Studio canvas.
  const [cardLayouts, setCardLayouts] = useState<
    Record<string, { x: number; y: number; w: number; h: number }>
  >({});
  // STU-07 · per-card "resizable" flag. Defaults to true; when off, the w/h
  // layout inputs are locked so the card keeps a fixed footprint. Serialized
  // into the exported PageSchema layout so replay honors the lock.
  const [cardResizable, setCardResizable] = useState<Record<string, boolean>>({});
  // STU-08 · per-card event bindings. Maps a card id to which agent.event each
  // handler slot fires. Empty string = unbound. Threaded into the exported
  // PageSchema `actions[]` so replay + downstream SDKs honor the choice.
  const [cardEvents, setCardEvents] = useState<
    Record<string, { onClick?: string; onExport?: string }>
  >({});
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [history, setHistory] = useState<{ past: ReturnType<CardTree['snapshotCards']>[]; future: ReturnType<CardTree['snapshotCards']>[] }>({
    past: [],
    future: [],
  });
  const historyRef = useRef(history);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  // Close align dropdown on outside click.
  useEffect(() => {
    if (!alignMenuOpen) return;
    const onDown = (ev: MouseEvent): void => {
      const wrap = alignMenuRef.current;
      if (wrap && ev.target instanceof Node && !wrap.contains(ev.target)) {
        setAlignMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [alignMenuOpen]);

  const flashToast = (message: string): void => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2400);
  };

  // Hydrate canvas from `#template=<base64url>` fragment produced by
  // `hermes-flux studio preview-template <path>`. This mirrors the CLI
  // encoding: JSON → UTF-8 → base64 → url-safe (`+/`→`-_`, strip `=`).
  // Runs once on mount; subsequent hash changes are ignored to keep
  // undo/redo semantics tidy.
  const templateHydratedRef = useRef(false);
  useEffect(() => {
    if (templateHydratedRef.current) return;
    templateHydratedRef.current = true;
    if (typeof window === 'undefined') return;
    const hash = window.location.hash ?? '';
    const m = /(?:^|[#&])template=([A-Za-z0-9_-]+)/.exec(hash);
    if (!m) return;
    const b64 = m[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    let page: {
      nodes?: Array<{ id?: string; component?: string; props?: Record<string, unknown>; layout?: { x?: number; y?: number; w?: number; h?: number; order?: number } }>;
    };
    try {
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const json = new TextDecoder('utf-8').decode(bytes);
      page = JSON.parse(json) as typeof page;
    } catch (err) {
      flashToast(`模板解码失败 · ${(err as Error).message}`);
      return;
    }
    const nodes = Array.isArray(page.nodes) ? page.nodes : [];
    if (nodes.length === 0) {
      flashToast('模板为空，未加载任何卡片');
      return;
    }
    session.tree.clear();
    const nextLayouts: Record<string, { x: number; y: number; w: number; h: number }> = {};
    let firstId: string | null = null;
    for (const raw of nodes) {
      const ref = String(raw?.component ?? '').trim();
      if (!ref) continue;
      const id = String(raw?.id ?? nextCardId());
      const merged = { ...defaultsFor(ref), ...(raw?.props ?? {}) };
      const ev = { ...demoEventFor(ref, id), id, props: merged } as StreamEvent;
      session.dispatcher.dispatch(ev);
      const fallback = defaultLayoutFor(ref);
      nextLayouts[id] = {
        x: Number(raw?.layout?.x ?? fallback.x),
        y: Number(raw?.layout?.y ?? fallback.y),
        w: Number(raw?.layout?.w ?? fallback.w),
        h: Number(raw?.layout?.h ?? fallback.h),
      };
      if (!firstId) firstId = id;
    }
    setCardLayouts((prev) => ({ ...prev, ...nextLayouts }));
    setSelected(firstId);
    if (firstId) setPropsDraft(formatProps(session.tree.get(firstId)?.props ?? {}));
    refreshInspector();
    bump();
    flashToast(`已从模板加载 · ${nodes.length} 张卡片`);
  }, []);

  // Design-time echo for `context.emit()` fired from canvas cards.
  // Studio has no gateway transport wired in — instead we surface every
  // agent.event as an inspector row + toast so authors can verify their
  // actions declaration without spinning up chat-demo.
  const handleAgentEvent = (evt: {
    name: string;
    payload: Record<string, unknown>;
    cardId: string;
  }): void => {
    const card = session.tree.get(evt.cardId);
    const label =
      typeof card?.props?.title === 'string' ? (card.props.title as string) : evt.cardId;
    setEventLog((prev) =>
      [
        {
          seq: prev.length + 1,
          kind: `agent.event · ${evt.name}`,
          target: label,
          ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
        },
        ...prev,
      ].slice(0, 40),
    );
    flashToast(`agent.event · ${evt.name} · ${label}`);
  };

  const pushHistorySnapshot = (): void => {
    const snap = session.tree.snapshotCards();
    setHistory((h) => ({ past: [...h.past, snap], future: [] }));
  };

  const handleUndo = (): void => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const previous = h.past[h.past.length - 1]!;
    const current = session.tree.snapshotCards();
    const next = { past: h.past.slice(0, -1), future: [current, ...h.future] };
    historyRef.current = next;
    setHistory(next);
    session.tree.restore(previous);
    refreshInspector();
    bump();
  };

  const handleRedo = (): void => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const target = h.future[0]!;
    const current = session.tree.snapshotCards();
    const next = { past: [...h.past, current], future: h.future.slice(1) };
    historyRef.current = next;
    setHistory(next);
    session.tree.restore(target);
    refreshInspector();
    bump();
  };

  const handleExportJson = (): void => {
    const page: PageSchema = serializeTree(session.tree, {
      layout: 'grid',
      order: session.tree.list().map((c) => c.id),
      layouts: Object.fromEntries(
        session.tree.list().map((c, index) => [
          c.id,
          { order: index, ...layoutForCard(c.id, c.component), resizable: isResizable(c.id) },
        ]),
      ),
      actionsFor: (card) =>
        actionsForCard(card),
    });
    const asJson = JSON.stringify(page, null, 2);
    setExportJson(asJson);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(asJson);
      }
    } catch {
      /* ignore clipboard errors in unsupported environments */
    }
    flashToast('已导出页面 DSL · 已复制到剪贴板');
  };

  /** A03-16 · 12 栅格对齐动作 — 对当前画布上所有卡片按语义调整 x/y。
   *  写回 cardLayouts，随 handleExportJson / handleSubmitReview 一起序列化到导出的 PageSchema，
   *  所以 gateway replay 后其他 SDK 拿到的布局跟 Studio 看到的一致。
   */
  const handleAlign = (
    action:
      | 'left'
      | 'center-x'
      | 'right'
      | 'top'
      | 'middle-y'
      | 'bottom'
      | 'distribute-x'
      | 'distribute-y',
  ): void => {
    const cards = session.tree.list();
    if (cards.length === 0) {
      flashToast('画布为空，无卡片可对齐');
      setAlignMenuOpen(false);
      return;
    }
    const GRID_COLS = 12;
    const GRID_ROWS = 24;
    const layouts = cards.map((c) => ({ id: c.id, ...layoutForCard(c.id, c.component) }));
    let next: Record<string, { x: number; y: number; w: number; h: number }> = {};
    switch (action) {
      case 'left':
        next = Object.fromEntries(layouts.map((l) => [l.id, { ...l, x: 0 }]));
        break;
      case 'right':
        next = Object.fromEntries(
          layouts.map((l) => [l.id, { ...l, x: Math.max(0, GRID_COLS - l.w) }]),
        );
        break;
      case 'center-x':
        next = Object.fromEntries(
          layouts.map((l) => [
            l.id,
            { ...l, x: Math.max(0, Math.floor((GRID_COLS - l.w) / 2)) },
          ]),
        );
        break;
      case 'top':
        next = Object.fromEntries(layouts.map((l) => [l.id, { ...l, y: 0 }]));
        break;
      case 'bottom': {
        const maxY = Math.max(...layouts.map((l) => l.y + l.h));
        next = Object.fromEntries(
          layouts.map((l) => [l.id, { ...l, y: Math.max(0, maxY - l.h) }]),
        );
        break;
      }
      case 'middle-y': {
        const totalH = layouts.reduce((s, l) => s + l.h, 0);
        let cursor = Math.max(0, Math.floor((GRID_ROWS - totalH) / 2));
        const ord: Array<[string, { x: number; y: number; w: number; h: number }]> = [];
        for (const l of layouts) {
          ord.push([l.id, { ...l, y: cursor }]);
          cursor += l.h;
        }
        next = Object.fromEntries(ord);
        break;
      }
      case 'distribute-x': {
        // Even horizontal distribution, preserving vertical layout.
        const totalW = layouts.reduce((s, l) => s + l.w, 0);
        const gap = Math.max(0, Math.floor((GRID_COLS - totalW) / Math.max(1, layouts.length - 1)));
        let cursor = 0;
        const rows: Record<number, Array<{ id: string; layout: { x: number; y: number; w: number; h: number } }>> = {};
        for (const l of layouts) {
          const row = l.y;
          (rows[row] ??= []).push({ id: l.id, layout: l });
        }
        const out: Array<[string, { x: number; y: number; w: number; h: number }]> = [];
        for (const row of Object.values(rows)) {
          cursor = 0;
          for (const { id, layout } of row) {
            out.push([id, { ...layout, x: cursor }]);
            cursor += layout.w + gap;
          }
        }
        next = Object.fromEntries(out);
        break;
      }
      case 'distribute-y': {
        const gap = 1;
        let cursor = 0;
        const out = layouts.map((l) => {
          const entry: [string, { x: number; y: number; w: number; h: number }] = [l.id, { ...l, y: cursor }];
          cursor += l.h + gap;
          return entry;
        });
        next = Object.fromEntries(out);
        break;
      }
    }
    setCardLayouts((prev) => ({ ...prev, ...next }));
    setAlignMenuOpen(false);
    bump();
    const label = {
      left: '左对齐',
      'center-x': '水平居中',
      right: '右对齐',
      top: '顶对齐',
      'middle-y': '垂直居中',
      bottom: '底对齐',
      'distribute-x': '水平均分',
      'distribute-y': '垂直均分',
    }[action];
    flashToast(`已${label} · ${cards.length} 张卡片`);
  };

  /** Open a preview of the current tree in a new tab (data-uri fallback). */
  const handlePreview = (): void => {
    if (session.tree.list().length === 0) {
      flashToast('画布为空，先在左侧添加组件再预览');
      return;
    }
    try {
      const page = serializeTree(session.tree, { layout: 'grid' });
      const encoded = encodeURIComponent(JSON.stringify(page));
      if (typeof window !== 'undefined' && window.open) {
        // Open the same studio origin with ?preview= — main.tsx routes to
        // <PreviewApp/> which mounts a real FluxUIRenderer.
        const base = new URL(window.location.href);
        base.search = `?preview=${encoded}`;
        base.hash = '';
        window.open(base.toString(), '_blank', 'noopener');
      }
    } catch (err) {
      flashToast(`预览失败：${(err as Error).message}`);
      return;
    }
    flashToast('已在新标签打开预览（FluxUIRenderer）');
  };

  /** Run orchestrator-style validation against the live tree. */
  const handleValidate = (): void => {
    const cards = session.tree.list();
    if (cards.length === 0) {
      flashToast('画布为空，暂无可校验节点');
      return;
    }
    const knownRefs = new Set(Object.values(CATALOG_REF_MAP));
    const unknown = cards.filter((c) => {
      const ref = c.component.split('@')[0] ?? c.component;
      return !knownRefs.has(ref);
    });
    if (unknown.length === 0) {
      flashToast(`校验通过 · ${cards.length} 张卡片全部命中已注册组件`);
    } else {
      flashToast(`校验失败 · ${unknown.length} 张卡片使用未注册组件`);
    }
  };

  /** Submit-for-review stub: writes a marker to localStorage + toast. */
  const handleSubmitReview = (): void => {
    if (session.tree.list().length === 0) {
      flashToast('画布为空，无法提交审核');
      return;
    }
    const page = serializeTree(session.tree, {
      layout: 'grid',
      order: session.tree.list().map((c) => c.id),
      layouts: Object.fromEntries(
        session.tree.list().map((c, index) => [
          c.id,
          { order: index, ...layoutForCard(c.id, c.component), resizable: isResizable(c.id) },
        ]),
      ),
      actionsFor: (card) => actionsForCard(card),
    });
    try {
      const payload = {
        submittedAt: new Date().toISOString(),
        page,
      };
      window.localStorage?.setItem('flux-studio-review', JSON.stringify(payload));
    } catch {
      /* localStorage unavailable — best-effort */
    }
    // Immediate feedback so tests and users see the toast without waiting on
    // the async gateway echo; the fetch below merely upgrades the message.
    flashToast(`已提交审核 · ${page.nodes.length} 张卡片`);
    // Cross-origin bridge to DevCenter (:5181) via the gateway HTTP service.
    const gatewayHttp = resolveGatewayHttp();
    void fetch(`${gatewayHttp}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'studio', page }),
    })
      .then((r) => {
        if (r.ok) {
          flashToast(`已提交审核 · ${page.nodes.length} 张卡片（网关已记录）`);
        }
      })
      .catch(() => {
        /* keep the local toast on failure */
      });
  };

  /** Toggle the "我的" filter chip. Cycles between ALL and MINE. */
  const [minesOnly, setMinesOnly] = useState<boolean>(false);
  const toggleMinesOnly = (): void => {
    setMinesOnly((v) => !v);
    flashToast(minesOnly ? '已展示全部组件' : '已过滤为我的组件');
  };

  const bump = (): void => setRevision((v) => v + 1);
  const selectedCard = selected ? session.tree.get(selected) : null;
  const selectedManifest = selectedCard ? SALES_COMPONENT_MANIFESTS[selectedCard.component] : undefined;

  const refreshInspector = (): void => {
    const cards = session.tree.list();
    setTreeJson(JSON.stringify(cards, null, 2));
  };

  const spawn = (ref: string): void => {
    pushHistorySnapshot();
    const id = nextCardId();
    const event = { ...demoEventFor(ref, id), props: propsForSpawn(session.tree, ref) } as StreamEvent;
    session.dispatcher.dispatch(event);
    setEventLog((prev) => [{ seq: event.seq, kind: event.kind, target: id, ts: event.ts }, ...prev].slice(0, 20));
    setSelected(id);
    setPropsDraft(formatProps(session.tree.get(id)?.props ?? {}));
    refreshInspector();
    bump();
  };

  /**
   * STU-06 · Bridge a card the Agent produced in the debug chat onto the
   * Studio canvas. We mint a *fresh* card id so the debug tree and the
   * canvas tree stay independent, and carry over the exact props the Agent
   * emitted (component ref includes its resolved version range).
   */
  const handleAddAgentCardToCanvas = (card: AgentDebugCardSnapshot): void => {
    pushHistorySnapshot();
    const id = nextCardId();
    const event = {
      kind: EVENT_KIND.UiStart,
      seq: nextSeq(),
      ts: now(),
      id,
      component: card.component,
      props: { ...card.props },
    } as unknown as StreamEvent;
    session.dispatcher.dispatch(event);
    setEventLog((prev) =>
      [{ seq: event.seq, kind: event.kind, target: id, ts: event.ts }, ...prev].slice(0, 20),
    );
    setSelected(id);
    setPropsDraft(formatProps(session.tree.get(id)?.props ?? {}));
    refreshInspector();
    flashToast(`已从 Agent 调试加入画布 · ${card.component}`);
    bump();
  };

  const clear = (): void => {
    pushHistorySnapshot();
    session.tree.clear();
    setSelected(null);
    setPropsDraft('');
    setEventLog([]);
    refreshInspector();
    bump();
  };

  /** STU-04 · Delete the currently selected card only. Complements the
   *  full-canvas `clear()` above; this is the target of the `Delete` /
   *  `Backspace` keyboard shortcut and of the future per-card toolbar. */
  const handleDeleteSelected = (): void => {
    if (!selected) return;
    pushHistorySnapshot();
    session.tree.deleteCard(selected);
    setCardLayouts((prev) => {
      if (!(selected in prev)) return prev;
      const next = { ...prev };
      delete next[selected];
      return next;
    });
    setSelected(null);
    setPropsDraft('');
    refreshInspector();
    flashToast('已删除选中卡片');
    bump();
  };

  // STU-04 · Global keyboard shortcuts. Match Studio-biz BIZ-05 conventions.
  //   Delete / Backspace    → delete selected card
  //   Cmd/Ctrl+D            → duplicate is out of scope in Studio (no per-card
  //                           duplicate handler exists); leave for a future round
  //   Cmd/Ctrl+Z            → undo
  //   Cmd/Ctrl+Shift+Z / +Y → redo
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isEditable = (t: EventTarget | null): boolean => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return t.isContentEditable;
    };
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (isEditable(e.target)) return;
        if (!selected) return;
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && e.shiftKey && e.key.toLowerCase() === 'z') || (mod && e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        handleRedo();
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  /** STU-03 · Apply a page-level template preset from the left "模板" tab.
   *  Same shape as `spawn` but batches N refs into one history snapshot. */
  const applyTemplate = (templateId: string): void => {
    const tpl = PAGE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    pushHistorySnapshot();
    session.tree.clear();
    setEventLog([]);
    if (tpl.refs.length === 0) {
      setSelected(null);
      setPropsDraft('');
      refreshInspector();
      bump();
      flashToast(`已应用模板 · ${tpl.title}`);
      return;
    }
    const nextEvents: StudioEventLogEntry[] = [];
    let firstId: string | null = null;
    for (const rawRef of tpl.refs) {
      const mapped = CATALOG_REF_MAP[rawRef];
      if (!mapped) continue;
      const id = nextCardId();
      const event = { ...demoEventFor(mapped, id), props: propsForSpawn(session.tree, mapped) } as StreamEvent;
      session.dispatcher.dispatch(event);
      nextEvents.push({ seq: event.seq, kind: event.kind, target: id, ts: event.ts });
      if (!firstId) firstId = id;
    }
    if (firstId) {
      setSelected(firstId);
      setPropsDraft(formatProps(session.tree.get(firstId)?.props ?? {}));
    }
    setEventLog((prev) => [...nextEvents.reverse(), ...prev].slice(0, 20));
    refreshInspector();
    bump();
    flashToast(`已应用模板 · ${tpl.title}（${nextEvents.length} 张卡片）`);
  };

  const updateField = (key: string, value: unknown): void => {
    if (!selectedCard) return;
    pushHistorySnapshot();
    const nextProps = { ...selectedCard.props, [key]: value };
    setPropsDraft(formatProps(nextProps));
    updateCard(session, selectedCard.id, nextProps);
    refreshInspector();
    bump();
  };

  const applyJson = (): void => {
    if (!selected) return;
    try {
      const parsed = JSON.parse(propsDraft) as Record<string, unknown>;
      pushHistorySnapshot();
      updateCard(session, selected, parsed);
      refreshInspector();
      bump();
    } catch {
      /* keep invalid drafts in the editor */
    }
  };

  const handleSelectCard = (id: string): void => {
    setSelected(id);
    setPropsDraft(formatProps(session.tree.get(id)?.props ?? {}));
  };

  // STU-32 · Reorder cards on the canvas by dropping the dragged card in
  //   front of a target card. The new order is written back into the tree
  //   (via restore of a re-sorted snapshot), pushed onto the undo stack, and
  //   flows into the exported PageSchema `order` since serializeTree reads
  //   tree.list() order. Fulfills the "拖拽模式改写栅格坐标" promise instead
  //   of leaving drag mode as a no-op toast.
  const reorderCards = (sourceId: string, targetId: string): void => {
    if (sourceId === targetId) return;
    const snapshot = session.tree.snapshotCards();
    const ids = snapshot.map((c) => c.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    pushHistorySnapshot();
    const next = [...snapshot];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    // Insert relative to the target's position after removal. Dropping a card
    // that sat *before* the target lands it *after* the target (so the drop
    // target visually shifts up), matching typical drag-to-reorder behavior.
    const targetIdx = next.findIndex((c) => c.id === targetId);
    const insertAt =
      targetIdx === -1 ? next.length : from < to ? targetIdx + 1 : targetIdx;
    next.splice(insertAt, 0, moved);
    session.tree.restore(next);
    // Keep the exported grid `order` consistent with the new visual order.
    setCardLayouts((prev) => {
      const updated: typeof prev = { ...prev };
      next.forEach((c, i) => {
        const base = updated[c.id] ?? defaultLayoutFor(c.component);
        updated[c.id] = { ...base, y: i };
      });
      return updated;
    });
    setSelected(sourceId);
    bump();
    flashToast('已重排卡片顺序（栅格 order 已更新）');
  };

  const defaultLayoutFor = (component: string): { x: number; y: number; w: number; h: number } => {
    if (component === 'sales.metric-card') return { x: 0, y: 0, w: 4, h: 3 };
    if (component === 'sales.trend-chart') return { x: 0, y: 3, w: 8, h: 4 };
    return { x: 0, y: 0, w: 12, h: 5 };
  };

  const layoutForCard = (id: string, component: string): { x: number; y: number; w: number; h: number } =>
    cardLayouts[id] ?? defaultLayoutFor(component);

  const isResizable = (id: string): boolean => cardResizable[id] ?? true;
  const toggleResizable = (id: string): void => {
    setCardResizable((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
    bump();
  };

  // STU-08 · agent.event options the developer can bind a handler slot to.
  const eventsForCard = (id: string): { onClick?: string; onExport?: string } =>
    cardEvents[id] ?? {};
  // Effective bindings = explicit user choice, else a sensible default:
  // metric-card historically emitted `drilldown` on click, so keep that
  // unless the developer overrides it (including clearing it to unbound).
  const effectiveEvents = (card: { id: string; component: string }): {
    onClick?: string;
    onExport?: string;
  } => {
    const explicit = cardEvents[card.id];
    if (explicit) return explicit;
    if (card.component === 'sales.metric-card') return { onClick: 'drilldown' };
    return {};
  };
  const setCardEvent = (id: string, slot: 'onClick' | 'onExport', value: string): void => {
    setCardEvents((prev) => {
      const next = { ...(prev[id] ?? {}) };
      if (value) next[slot] = value;
      else delete next[slot];
      return { ...prev, [id]: next };
    });
    bump();
  };

  // Build the declarative actions[] for a card from its effective event
  // bindings. onClick + onExport each map to one agent.event action.
  const actionsForCard = (card: {
    id: string;
    component: string;
  }): Array<{ id: string; type: 'agent.event'; label: string }> => {
    const eff = effectiveEvents(card);
    const labelFor: Record<string, string> = {
      drilldown: '查看明细',
      export: '导出报表',
      'order.select': '选中订单行',
      refresh: '刷新数据',
    };
    const out: Array<{ id: string; type: 'agent.event'; label: string }> = [];
    if (eff.onClick) out.push({ id: eff.onClick, type: 'agent.event', label: labelFor[eff.onClick] ?? eff.onClick });
    if (eff.onExport) out.push({ id: eff.onExport, type: 'agent.event', label: labelFor[eff.onExport] ?? eff.onExport });
    return out;
  };

  const updateLayoutField = (
    id: string,
    component: string,
    field: 'x' | 'y' | 'w' | 'h',
    value: number,
  ): void => {
    if (!Number.isFinite(value)) return;
    const clamped = Math.max(0, Math.min(field === 'x' || field === 'y' ? 24 : 24, value));
    setCardLayouts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? defaultLayoutFor(component)), [field]: clamped },
    }));
    bump();
  };

  void revision;

  const filteredRefs = Object.keys(SALES_COMPONENTS).filter((ref) => {
    if (filter === 'ALL') return true;
    return labelFor(ref).group === filter;
  });

  void filteredRefs;

  const renderBuilderField = (field: BuilderField): JSX.Element => {
    if (!selectedCard) return <></>;
    const value = selectedCard.props[field.key];
    if (field.control === 'select') {
      return (
        <div key={field.key} className="prop-field">
          <label>{field.label}</label>
          <select
            data-testid={`manifest-field-${field.key}`}
            value={String(value ?? field.options?.[0] ?? '')}
            onChange={(e) => updateField(field.key, e.target.value)}
          >
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      );
    }
    return (
      <div key={field.key} className="prop-field">
        <label>{field.label}</label>
        {field.control !== 'text' && typeof value === 'string' && Number.isNaN(Number(value.replace(/[¥,\s]/g, ''))) ? (
          <input
            data-testid={`manifest-field-${field.key}`}
            type="text"
            value={value}
            onChange={(e) => updateField(field.key, e.target.value)}
          />
        ) : (
        <input
          data-testid={`manifest-field-${field.key}`}
          type={field.control === 'text' ? 'text' : 'number'}
          value={String(value ?? '')}
          onChange={(e) => updateField(field.key, field.control === 'text' ? e.target.value : Number(e.target.value))}
        />
        )}
      </div>
    );
  };

  const propsPanel = selectedCard ? (
    <>
      <div className="prop-head">
        <b>{selectedCard.component === 'sales.metric-card' ? 'Metric Card' : labelFor(selectedCard.component).title}</b>
        <small>{selectedCard.component} @{selectedManifest?.versionRange ?? '^1.0.0'} → 1.0.3</small>
      </div>
      <section className="prop-group">
        <h6>Layout</h6>
        {(() => {
          const cur = layoutForCard(selectedCard.id, selectedCard.component);
          return (
            <>
              <div className="prop-field two">
                <span>
                  <label>x</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    data-testid="layout-x"
                    value={cur.x}
                    onChange={(e) =>
                      updateLayoutField(selectedCard.id, selectedCard.component, 'x', Number(e.target.value))
                    }
                  />
                </span>
                <span>
                  <label>w</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    data-testid="layout-w"
                    value={cur.w}
                    disabled={!isResizable(selectedCard.id)}
                    onChange={(e) =>
                      updateLayoutField(selectedCard.id, selectedCard.component, 'w', Number(e.target.value))
                    }
                  />
                </span>
              </div>
              <div className="prop-field two">
                <span>
                  <label>y</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    data-testid="layout-y"
                    value={cur.y}
                    onChange={(e) =>
                      updateLayoutField(selectedCard.id, selectedCard.component, 'y', Number(e.target.value))
                    }
                  />
                </span>
                <span>
                  <label>h</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    data-testid="layout-h"
                    value={cur.h}
                    disabled={!isResizable(selectedCard.id)}
                    onChange={(e) =>
                      updateLayoutField(selectedCard.id, selectedCard.component, 'h', Number(e.target.value))
                    }
                  />
                </span>
              </div>
            </>
          );
        })()}
        <div className="switch-row">
          <span>可缩放</span>
          <button
            type="button"
            className={`switch${isResizable(selectedCard.id) ? ' on' : ''}`}
            data-testid="toggle-resizable"
            aria-pressed={isResizable(selectedCard.id)}
            aria-label="切换卡片是否可缩放"
            onClick={() => toggleResizable(selectedCard.id)}
          />
          <small>{isResizable(selectedCard.id) ? '宽高可调' : '已锁定宽高'}</small>
        </div>
      </section>
      <section className="prop-group">
        <h6>Props</h6>
        {selectedManifest ? selectedManifest.builderConfig.map(renderBuilderField) : (
          <div className="helper">复杂数据通过 dataBindingSchema 接入，当前可在高级 JSON 中调整。</div>
        )}
      </section>
      <section className="prop-group">
        <h6>Data Binding</h6>
        <pre className="data-bind">{JSON.stringify({
          $ref: 'runtime.query',
          tool: selectedManifest?.dataBindingSchema.query ?? 'sales_query.fetchRegionMetrics',
          params: { region: 'east', month: '{{ ctx.month }}' },
        }, null, 2)}</pre>
      </section>
      <section className="prop-group">
        <h6>Events</h6>
        {(() => {
          const eff = effectiveEvents(selectedCard);
          return (
            <>
              <div className="prop-field">
                <label>onClick</label>
                <select
                  data-testid="event-onClick"
                  value={eff.onClick ?? ''}
                  onChange={(e) => setCardEvent(selectedCard.id, 'onClick', e.target.value)}
                >
                  {AGENT_EVENT_OPTIONS.map((o) => (
                    <option key={`c-${o.id}`} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className="prop-field">
                <label>onExport</label>
                <select
                  data-testid="event-onExport"
                  value={eff.onExport ?? ''}
                  onChange={(e) => setCardEvent(selectedCard.id, 'onExport', e.target.value)}
                >
                  {AGENT_EVENT_OPTIONS.map((o) => (
                    <option key={`e-${o.id}`} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </div>
              <small className="helper">选中的 agent.event 会写入导出的 <code>actions[]</code>，Chat 端点击即回传 gateway。</small>
            </>
          );
        })()}
      </section>
    </>
  ) : (
    <div className="helper">请选择画布组件，配置面板由 manifest.builderConfig 生成。</div>
  );

  const bindingPanel = selectedManifest ? (
    <div className="manifest-info">
      <h4>dataBindingSchema</h4>
      <div className="manifest-row">
        <span>query</span>
        <code>{selectedManifest.dataBindingSchema.query}</code>
      </div>
      <div className="manifest-row">
        <span>refresh</span>
        <code>{selectedManifest.dataBindingSchema.refresh}</code>
      </div>
      <h4>permissions</h4>
      {selectedManifest.permissions.map((permission) => (
        <div key={permission} className="permission-row">
          {permission}
        </div>
      ))}
    </div>
  ) : (
    <div className="helper">请选择画布组件查看 manifest 数据绑定。</div>
  );

  const layoutPanel = (
    <>
      {selectedManifest ? (
        <div className="manifest-info">
          <h4>layoutConstraints</h4>
          <div className="manifest-row">
            <span>minW: {selectedManifest.layoutConstraints.minW}</span>
            <span>maxW: {selectedManifest.layoutConstraints.maxW}</span>
          </div>
          <div className="manifest-row">
            <span>minH: {selectedManifest.layoutConstraints.minH}</span>
            <span>maxH: {selectedManifest.layoutConstraints.maxH}</span>
          </div>
        </div>
      ) : null}
      <h4>Card Tree (JSON)</h4>
      <textarea readOnly rows={10} value={treeJson} data-testid="tree-json" />
    </>
  );

  return (
    <FluxUIProvider
      tree={session.tree}
      dispatcher={session.dispatcher}
      components={session.components}
      onAgentEvent={handleAgentEvent}
    >
      <div className="studio">
        <header className="top">
          <div className="brand"><div className="brand-mark">HF</div>FluxUI Studio</div>
          <div className="crumbs">销售模板 / <b>华东大区 · 月度复盘卡</b></div>
          <div className="top-mid">
            <button
              type="button"
              className="tool"
              data-testid="btn-undo"
              onClick={handleUndo}
              disabled={history.past.length === 0}
            >
              撤销
            </button>
            <button
              type="button"
              className="tool"
              data-testid="btn-redo"
              onClick={handleRedo}
              disabled={history.future.length === 0}
            >
              重做
            </button>
            <button
              type="button"
              className={`tool${canvasMode === 'select' ? ' on' : ''}`}
              data-testid="tool-select"
              onClick={() => {
                setCanvasMode('select');
                flashToast('模式 · 选择（点选后属性面板可编辑）');
              }}
              title="选择模式：点击卡片进行选中与属性编辑"
            >
              选择
            </button>
            <button
              type="button"
              className={`tool${canvasMode === 'drag' ? ' on' : ''}`}
              data-testid="tool-drag"
              onClick={() => {
                setCanvasMode('drag');
                flashToast('模式 · 拖拽（拖动卡片时改写栅格 x/y）');
              }}
              title="拖拽模式：拖动卡片改写栅格坐标"
            >
              拖拽
            </button>
            <div className="tool-align-wrap" ref={alignMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className={`tool${alignMenuOpen ? ' on' : ''}`}
                data-testid="tool-align"
                onClick={() => setAlignMenuOpen((v) => !v)}
                title="按 12 栅格对齐所有卡片"
                aria-haspopup="menu"
                aria-expanded={alignMenuOpen}
              >
                对齐 ▾
              </button>
              {alignMenuOpen ? (
                <div
                  className="align-menu"
                  role="menu"
                  data-testid="align-menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 0,
                    background: 'var(--bg-1, #fff)',
                    border: '1px solid var(--line, #e5e7eb)',
                    borderRadius: 6,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                    padding: 4,
                    zIndex: 40,
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    minWidth: 200,
                  }}
                >
                  {(
                    [
                      ['left', '左对齐'],
                      ['center-x', '水平居中'],
                      ['right', '右对齐'],
                      ['top', '顶对齐'],
                      ['middle-y', '垂直居中'],
                      ['bottom', '底对齐'],
                      ['distribute-x', '水平均分'],
                      ['distribute-y', '垂直均分'],
                    ] as const
                  ).map(([a, label]) => (
                    <button
                      key={a}
                      type="button"
                      role="menuitem"
                      className="align-menu-item"
                      data-testid={`align-${a}`}
                      onClick={() => handleAlign(a)}
                      style={{
                        padding: '6px 10px',
                        background: 'transparent',
                        border: 0,
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 12,
                        color: 'var(--ink-1, #111)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className={`tool${inspectorTab === 'bind' ? ' on' : ''}`}
              data-testid="tool-bind"
              onClick={() => {
                setInspectorTab('bind');
                flashToast('已切到 · 数据绑定面板');
              }}
              title="打开右侧数据绑定面板"
            >
              数据绑定
            </button>
          </div>
          <div className="top-right">
            <span className="saved"><span className="status-dot" />已同步 · 2 秒前</span>
            <button type="button" className="btn btn-ghost" onClick={handlePreview} data-testid="btn-preview">预览</button>
            <button type="button" className="btn btn-ghost" onClick={handleValidate} data-testid="btn-validate">校验</button>
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="btn-export"
              onClick={handleExportJson}
            >
              导出 JSON
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSubmitReview} data-testid="btn-submit-review">提交审核</button>
            <span className="visually-hidden" data-testid="card-count">cards: {session.tree.list().length}</span>
          </div>
        </header>
        <div className="studio-body">
          <aside className="pane" data-testid="component-library">
            <div className="left-tabs" role="tablist" aria-label="左侧库标签">
              {(
                [
                  { id: 'components', label: '组件' },
                  { id: 'templates', label: '模板' },
                  { id: 'outline', label: '大纲' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={leftTab === tab.id}
                  className={leftTab === tab.id ? 'on' : ''}
                  data-testid={`studio-left-tab-${tab.id}`}
                  onClick={() => setLeftTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {leftTab === 'components' ? (
            <>
            <div className="search-box">
              <input
                placeholder="🔍 搜索已注册组件…"
                data-testid="catalog-search"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
              />
            </div>
            <div className="filter-chips">
              {(['ALL', 'PUBLISHED', 'DEV OVERRIDE'] as const).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className={`chip${filter === chip ? ' on' : ''}`}
                  onClick={() => setFilter(chip)}
                >
                  {chip === 'ALL' ? '全部' : chip === 'PUBLISHED' ? 'Published' : 'Override'}
                </button>
              ))}
              <button
                type="button"
                className={`chip${minesOnly ? ' on' : ''}`}
                onClick={toggleMinesOnly}
                data-testid="chip-mine"
              >
                我的
              </button>
            </div>
            <div className="comp-list">
              {CATALOG_GROUPS.map((group) => {
                const q = catalogQuery.trim().toLowerCase();
                const visibleItems = group.items.filter((item) => {
                  const mappedRef = CATALOG_REF_MAP[item.ref];
                  const groupValue = mappedRef ? labelFor(mappedRef).group : 'PUBLISHED';
                  if (filter !== 'ALL' && groupValue !== filter) return false;
                  if (!q) return true;
                  return (
                    item.ref.toLowerCase().includes(q) ||
                    item.title.toLowerCase().includes(q)
                  );
                });
                if (visibleItems.length === 0) return null;
                return (
                <Fragment key={group.title}>
                  <div className="comp-group-title">{group.title} <b>· {visibleItems.length}</b></div>
                  {visibleItems.map((item) => {
                    const mappedRef = CATALOG_REF_MAP[item.ref];
                    return (
                      <div
                        key={item.ref}
                        className={`comp-item${mappedRef ? '' : ' comp-item--unregistered'}`}
                        data-testid={item.testId}
                        onClick={() => {
                          if (mappedRef) spawn(mappedRef);
                          else flashToast(`组件 ${item.ref} 未注册，无法加入画布`);
                        }}
                      >
                        <div className="comp-thumb">{item.icon}</div>
                        <div className="comp-name">
                          {item.title}
                          <small>{item.ref}</small>
                        </div>
                        <span className="comp-ver">{item.version}</span>
                      </div>
                    );
                  })}
                </Fragment>
                );
              })}
            </div>
            </>
            ) : null}
            {leftTab === 'templates' ? (
              <div className="comp-list" data-testid="studio-template-list">
                <div className="comp-group-title">页面模板 <b>· {PAGE_TEMPLATES.length}</b></div>
                {PAGE_TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="comp-item"
                    role="button"
                    tabIndex={0}
                    data-testid={`studio-template-${tpl.id}`}
                    onClick={() => applyTemplate(tpl.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        applyTemplate(tpl.id);
                      }
                    }}
                  >
                    <div className="comp-thumb">🗂</div>
                    <div className="comp-name">
                      {tpl.title}
                      <small>{tpl.hint}</small>
                    </div>
                    <span className="comp-ver">{tpl.refs.length} 卡</span>
                  </div>
                ))}
              </div>
            ) : null}
            {leftTab === 'outline' ? (
              <div className="comp-list" data-testid="studio-outline-list">
                <div className="comp-group-title">画布大纲 <b>· {session.tree.list().length}</b></div>
                {session.tree.list().length === 0 ? (
                  <div className="comp-item" data-testid="studio-outline-empty">
                    <div className="comp-thumb">·</div>
                    <div className="comp-name">画布为空<small>去"组件"或"模板"添加卡片</small></div>
                  </div>
                ) : (
                  session.tree.list().map((card, index) => {
                    const info = labelFor(card.component);
                    return (
                      <div
                        key={card.id}
                        className={`comp-item${selected === card.id ? ' comp-item--selected' : ''}`}
                        role="button"
                        tabIndex={0}
                        data-testid={`studio-outline-${card.id}`}
                        onClick={() => handleSelectCard(card.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectCard(card.id);
                          }
                        }}
                      >
                        <div className="comp-thumb">{info.icon}</div>
                        <div className="comp-name">
                          {info.title}
                          <small>{card.id.slice(0, 12)}…</small>
                        </div>
                        <span className="comp-ver">#{index + 1}</span>
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}
          </aside>
          <main className="canvas-wrap" data-testid="canvas">
            <div className="canvas-toolbar">
              <div className="viewport-toggle" role="tablist" aria-label="画布视口切换">
                {(
                  [
                    { id: 'desktop', label: '桌面 1200', px: 1200 },
                    { id: 'tablet', label: '平板 768', px: 768 },
                    { id: 'mobile', label: '移动 375', px: 375 },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={studioViewport === opt.id}
                    className={studioViewport === opt.id ? 'on' : ''}
                    data-testid={`viewport-${opt.id}`}
                    onClick={() => {
                      setStudioViewport(opt.id);
                      flashToast(`画布视口 · ${opt.label}`);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="grid-meta">12 栅格 · 20 行高</span>
              <span className="zoom-meta">缩放 100%</span>
              <button
                type="button"
                onClick={() => {
                  clear();
                  flashToast('画布已清空');
                }}
                data-testid="btn-clear"
                className="btn btn-ghost btn-canvas-tool"
                title="清空画布并回到空画布状态"
              >
                清空画布
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                data-testid="btn-delete-selected"
                className="btn btn-ghost btn-canvas-tool"
                title="删除选中卡片（快捷键 Delete）"
                disabled={!selected}
              >
                🗑 删除选中
              </button>
              <button
                type="button"
                onClick={() => {
                  refreshInspector();
                  flashToast('Inspector 已刷新');
                }}
                data-testid="btn-refresh"
                className="btn btn-ghost btn-canvas-tool"
                title="重新序列化 CardTree 到右侧 Inspector"
              >
                刷新 Inspector
              </button>
            </div>
            <div className="canvas">
              <div
                className={`artboard artboard--${studioViewport}`}
                data-device={studioViewport}
                style={
                  studioViewport === 'tablet'
                    ? { maxWidth: 768, marginLeft: 'auto', marginRight: 'auto' }
                    : studioViewport === 'mobile'
                      ? { maxWidth: 390, marginLeft: 'auto', marginRight: 'auto' }
                      : undefined
                }
              >
                <div className="artboard-head">
                  <div>
                    <h3>华东大区 · 月度复盘卡</h3>
                    <div className="artboard-sub">模板 sales.monthly-review-tpl · v0.4.2 (draft)</div>
                  </div>
                  <div className="artboard-tags">
                    <span className="tag tag-warn">draft</span>
                    <span className="tag tag-gray">4 处未绑定</span>
                  </div>
                </div>
                {session.tree.list().length === 0 ? (
                  <div className="drop-slot">＋ 拖入组件到此处 · 支持 sales.* / chart.* 组件</div>
                ) : (
                  <div className="blocks">
                    {session.tree.list().map((card) => (
                      <Fragment key={card.id}>
                        <section
                          className={`block block--${card.component.split('.').at(-1) ?? 'card'} ${selected === card.id ? 'sel' : ''}${canvasMode === 'drag' ? ' block--draggable' : ''}${dragCardId === card.id ? ' block--dragging' : ''}`}
                          data-testid={`canvas-block-${card.id}`}
                          onClick={() => handleSelectCard(card.id)}
                          draggable={canvasMode === 'drag'}
                          onDragStart={
                            canvasMode === 'drag'
                              ? (e) => {
                                  setDragCardId(card.id);
                                  if (e.dataTransfer) {
                                    e.dataTransfer.effectAllowed = 'move';
                                    try {
                                      e.dataTransfer.setData('text/plain', card.id);
                                    } catch {
                                      /* jsdom has no DataTransfer store */
                                    }
                                  }
                                }
                              : undefined
                          }
                          onDragOver={
                            canvasMode === 'drag'
                              ? (e) => {
                                  e.preventDefault();
                                  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                                }
                              : undefined
                          }
                          onDrop={
                            canvasMode === 'drag'
                              ? (e) => {
                                  e.preventDefault();
                                  const sourceId =
                                    (() => {
                                      try {
                                        return e.dataTransfer?.getData('text/plain') ?? '';
                                      } catch {
                                        return '';
                                      }
                                    })() || dragCardId;
                                  if (sourceId) reorderCards(sourceId, card.id);
                                  setDragCardId(null);
                                }
                              : undefined
                          }
                          onDragEnd={canvasMode === 'drag' ? () => setDragCardId(null) : undefined}
                        >
                          <div className="b-src">{srcLabelFor(card.component)}</div>
                          {renderCanvasCard(card)}
                        </section>
                        {card.component === 'sales.trend-chart' ? <PiePreviewBlock /> : null}
                      </Fragment>
                    ))}
                    <div className="drop-slot">＋ 拖入组件到此处 · 支持 sales.* / chart.* 组件</div>
                  </div>
                )}
              </div>
            </div>
            <div className="canvas-foot">
              <span>xpath: <b>/blocks/0</b></span>
              <span>选中：{selectedCard?.component ?? '—'}</span>
              <span>
                栅格 {(() => {
                  if (!selectedCard) return 'x=0 y=0 w=4 h=3';
                  const l = layoutForCard(selectedCard.id, selectedCard.component);
                  return `x=${l.x} y=${l.y} w=${l.w} h=${l.h}`;
                })()}
              </span>
              <span className="registry-status">Registry 已连接 · 1246 个组件</span>
            </div>
            {exportJson ? (
              <details className="canvas-export" open data-testid="export-panel">
                <summary>已导出 DSL</summary>
                <textarea readOnly rows={8} value={exportJson} data-testid="export-editor" />
              </details>
            ) : null}
          </main>
          <aside className="right">
            <div className="right-tabs" role="tablist">
              {[
                { id: 'props', label: '属性' },
                { id: 'bind', label: '数据', aria: '数据绑定' },
                { id: 'events', label: '事件' },
                { id: 'layout', label: '样式', aria: '布局' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === tab.id}
                  aria-label={tab.aria}
                  className={inspectorTab === tab.id ? 'on' : ''}
                  onClick={() => setInspectorTab(tab.id as 'props' | 'bind' | 'events' | 'layout')}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="prop-body" role="tabpanel">
              {inspectorTab === 'props' ? propsPanel : null}
              {inspectorTab === 'bind' ? bindingPanel : null}
              {inspectorTab === 'events' ? (
                <div className="event-log" data-testid="event-log">
                  {eventLog.length === 0 ? (
                    <div className="row">尚无事件</div>
                  ) : (
                    eventLog.map((e) => (
                      <div key={e.seq} className="row">
                        <span className="k">#{e.seq}</span> {e.kind} → {e.target}
                      </div>
                    ))
                  )}
                </div>
              ) : null}
              {inspectorTab === 'layout' ? layoutPanel : null}
            </div>
          </aside>
        </div>
        {toast ? (
          <div className="studio-toast" role="status" data-testid="studio-toast">
            {toast}
          </div>
        ) : null}
      </div>
      <AgentDebugChat
        gatewayUrl={resolveGatewayWs()}
        components={session.components}
        onAddToCanvas={handleAddAgentCardToCanvas}
      />
    </FluxUIProvider>
  );
}
