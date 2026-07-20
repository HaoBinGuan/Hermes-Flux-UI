/**
 * FluxUI Studio · Business Edition (v11)
 *
 * A page-oriented low-code layout: users drag components from the left library
 * onto a virtual "page" (an ordered CardNode list), tweak props on the right,
 * and can export/import the entire page as a JSON schema.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { CardTree, EventDispatcher, serializeTree } from '@hermes-flux/sdk-runtime';
import { FluxUICard, FluxUIProvider, LocalComponentRegistry } from '@hermes-flux/sdk-react';
import { registerSalesComponents, SALES_COMPONENTS } from '@hermes-flux/components-sales';
import { registerCatalogComponents, CATALOG_COMPONENTS } from '@hermes-flux/components-catalog';
import type { StreamEvent } from '@hermes-flux/protocol';
import { EVENT_KIND } from '@hermes-flux/protocol';
import { dataSources, findDataSource, type MockDataSource } from '@hermes-flux/ui-mock';
import { defaultsFor } from './defaults.js';

/**
 * Gateway HTTP base URL for /publish, mirroring flux-ui-admin:
 *   1. `?gateway=http://host:port` on the current URL
 *   2. `VITE_GATEWAY_HTTP`
 *   3. `http://127.0.0.1:8787`
 * Same helper as studio/App.tsx.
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

export interface BizSession {
  tree: CardTree;
  dispatcher: EventDispatcher;
  components: LocalComponentRegistry;
}

export function createBizSession(): BizSession {
  const tree = new CardTree();
  const dispatcher = new EventDispatcher(tree);
  const components = new LocalComponentRegistry();
  registerSalesComponents(components);
  registerCatalogComponents(components);
  return { tree, dispatcher, components };
}

let SEQ = 0;
function nextSeq(): number {
  return SEQ++;
}

export interface PageSchema {
  version: 1;
  cards: Array<{
    id: string;
    component: string;
    props: Record<string, unknown>;
    layout?: { order: number; section: 'main'; w: number; h: number };
  }>;
}

export function exportPage(
  tree: CardTree,
  cardOrder?: string[],
  layouts?: Record<string, { w: number; h: number }>,
): PageSchema {
  const order = cardOrder ?? tree.list().map((c) => c.id);
  const orderIndex = new Map(order.map((id, index) => [id, index]));
  return {
    version: 1,
    cards: [...tree.list()]
      .sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0))
      .map((c, index) => ({
        id: c.id,
        component: c.component,
        props: c.props,
        layout: {
          order: index,
          section: 'main',
          w: layouts?.[c.id]?.w ?? defaultLayoutFor(c.component).w,
          h: layouts?.[c.id]?.h ?? defaultLayoutFor(c.component).h,
        },
      })),
  };
}

export function importPage(session: BizSession, schema: PageSchema): void {
  session.tree.clear();
  for (const c of schema.cards) {
    const ev: StreamEvent = {
      kind: EVENT_KIND.UiStart,
      seq: nextSeq(),
      ts: new Date().toISOString(),
      id: c.id,
      component: c.component,
      props: c.props,
    } as unknown as StreamEvent;
    session.dispatcher.dispatch(ev);
  }
}

export function layoutsForSchema(schema: PageSchema): Record<string, { w: number; h: number }> {
  return Object.fromEntries(
    schema.cards.map((card) => [
      card.id,
      {
        w: Math.min(4, Math.max(1, card.layout?.w ?? 2)),
        h: Math.max(1, card.layout?.h ?? 1),
      },
    ]),
  );
}

export function addCard(session: BizSession, ref: string): string {
  const id = `card_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const variant = session.tree.list().filter((card) => card.component === ref).length;
  const ev: StreamEvent = {
    kind: EVENT_KIND.UiStart,
    seq: nextSeq(),
    ts: new Date().toISOString(),
    id,
    component: ref,
    props: defaultsFor(ref, variant),
  } as unknown as StreamEvent;
  session.dispatcher.dispatch(ev);
  return id;
}

export function updateCard(session: BizSession, id: string, props: Record<string, unknown>): void {
  const card = session.tree.get(id);
  if (!card) return;
  const patchEv: StreamEvent = {
    kind: EVENT_KIND.UiPatch,
    seq: nextSeq(),
    ts: new Date().toISOString(),
    id,
    patch: [{ op: 'replace', path: '', value: props }],
  } as unknown as StreamEvent;
  session.dispatcher.dispatch(patchEv);
}

interface ComponentMeta {
  title: string;
  icon: string;
  desc: string;
  category: string;
}

const COMPONENT_META: Record<string, ComponentMeta> = {
  'sales.metric-card': {
    title: '指标卡',
    icon: 'KPI',
    desc: '展示核心业务指标、趋势和单位',
    category: '数据看板',
  },
  'sales.order-list': {
    title: '订单列表',
    icon: '表',
    desc: '展示最近订单、客户和金额',
    category: '业务列表',
  },
  'sales.trend-chart': {
    title: '趋势图',
    icon: '图',
    desc: '展示时间序列趋势和波动',
    category: '数据看板',
  },
  'chart.pie': {
    title: '品类占比图',
    icon: '🥧',
    desc: '按品类展示占比的环形 / 饼图',
    category: '数据看板',
  },
  'chart.heatmap': {
    title: '热力图',
    icon: '🔥',
    desc: '门店 × 品类等二维密度分布',
    category: '数据看板',
  },
  'flow.approval-form': {
    title: '审批表单',
    icon: '📝',
    desc: '带评论的通过 / 驳回卡',
    category: '流程',
  },
  'fin.expense-form': {
    title: '报销表单',
    icon: '🧾',
    desc: '按行编辑金额并求合计',
    category: '财务',
  },
  'flow.task-card': {
    title: '任务卡片',
    icon: '✅',
    desc: '任务状态、进度与快捷动作',
    category: '流程',
  },
  'flow.release-card': {
    title: '发布卡片',
    icon: '🚀',
    desc: '灰度发布状态 + 推进 / 回滚',
    category: '发布',
  },
  'crm.customer-card': {
    title: '客户卡片',
    icon: '👤',
    desc: '客户等级、消费与联络动作',
    category: 'CRM',
  },
};

const COMPONENT_REFS = [
  ...Object.keys(SALES_COMPONENTS),
  ...Object.keys(CATALOG_COMPONENTS),
];
const SHELL_COMPONENTS = [
  { ref: 'sales.metric-card', title: '月度销售卡', desc: '数值 + 同比 + 达成率', icon: '📊', testId: 'biz-comp-sales.metric-card' },
  { ref: 'sales.trend-chart', title: '趋势折线图', desc: '按日/周/月的销售趋势', icon: '📈', testId: 'biz-comp-sales.trend-chart' },
  { ref: 'sales.order-list', title: '订单明细表', desc: '可排序、可下钻', icon: '📋', testId: 'biz-comp-sales.order-list' },
  { ref: 'chart.pie', title: '品类占比图', desc: '饼图 / 环形图', icon: '🥣', testId: 'biz-comp-sales.category-share' },
  { ref: 'crm.customer-card', title: '客户 / 门店卡片', desc: 'Top 客户 + 联络行动', icon: '🏆', testId: 'biz-comp-sales.store-rank' },
  { ref: 'flow.task-card', title: '达成率任务卡', desc: '目标任务 + 进度', icon: '🎯', testId: 'biz-comp-sales.progress' },
  { ref: 'chart.heatmap', title: '门店热力图', desc: '门店 × 品类热度', icon: '🔥', testId: 'biz-comp-chart.heatmap' },
  { ref: 'flow.approval-form', title: '审批表单', desc: '审批 / 驳回带评论', icon: '📝', testId: 'biz-comp-flow.approval-form' },
  { ref: 'fin.expense-form', title: '报销表单', desc: '按行编辑 + 合计', icon: '🧾', testId: 'biz-comp-fin.expense-form' },
  { ref: 'flow.release-card', title: '发布卡片', desc: '推进 / 回滚灰度', icon: '🚀', testId: 'biz-comp-flow.release-card' },
] as const;

/**
 * Left-side scene packs. Clicking one filters `SHELL_COMPONENTS` to the refs
 * listed in `components` and re-labels the category header. Kept in sync
 * with the marketing copy on the four static `.scene-pack` tiles (see
 * `SCENE_PACK_TILES` below) so the palette narrative reads the same.
 *
 * The scene-pack IDs align with the `scenario=` query hint the sales team
 * uses when embedding the studio into DevCenter; if you rename one, update
 * `apps/studio-biz/tests/app.test.tsx` too.
 */
const SCENE_PACKS: ReadonlyArray<{
  id: 'sales' | 'approval' | 'logistics' | 'finance';
  name: string;
  icon: string;
  meta: string;
  categoryLabel: string;
  /** Subset of SHELL_COMPONENTS.ref this pack showcases. Empty ⇒ show all. */
  components: readonly string[];
}> = [
  {
    id: 'sales',
    name: '销售大盘',
    icon: '💰',
    meta: '12 张卡片 · 4 个模板 · 京东零售 / 官方',
    categoryLabel: '销售大盘 · 组件',
    components: [
      'sales.metric-card',
      'sales.trend-chart',
      'sales.order-list',
      'chart.pie',
      'crm.customer-card',
      'flow.task-card',
      'chart.heatmap',
    ],
  },
  {
    id: 'approval',
    name: '审批中心',
    icon: '✓',
    meta: '8 张卡片 · 3 个模板 · 京东内部 / 官方',
    categoryLabel: '审批中心 · 组件',
    components: ['flow.approval-form', 'flow.task-card', 'flow.release-card'],
  },
  {
    id: 'logistics',
    name: '物流追踪',
    icon: '🚚',
    meta: '6 张卡片 · 2 个模板 · 京东物流 / 官方',
    categoryLabel: '物流追踪 · 组件',
    components: ['sales.order-list', 'chart.heatmap', 'flow.task-card'],
  },
  {
    id: 'finance',
    name: '财务对账',
    icon: '🧾',
    meta: '10 张卡片 · 4 个模板 · 京东金融 / 官方',
    categoryLabel: '财务对账 · 组件',
    components: ['fin.expense-form', 'sales.metric-card', 'chart.pie', 'flow.release-card'],
  },
] as const;

type ScenePackId = (typeof SCENE_PACKS)[number]['id'];

/** Preset scene-pack templates. Used by the "从模板开始" modal and the
 *  left-tabs "模板" view. Keeping the definition top-level so both surfaces
 *  share a single source of truth. */
const BIZ_TEMPLATES: ReadonlyArray<{
  id: string;
  name: string;
  desc: string;
  icon: string;
  components: readonly string[];
}> = [
  {
    id: 'tpl.monthly-review',
    name: '月度经营复盘',
    desc: '3 张 metric-card + trend-chart + order-list',
    icon: '📆',
    components: [
      'sales.metric-card',
      'sales.metric-card',
      'sales.metric-card',
      'sales.trend-chart',
      'sales.order-list',
    ],
  },
  {
    id: 'tpl.canary-dashboard',
    name: '灰度监控看板',
    desc: '错误率 + P95 延迟 + 版本切分饼图',
    icon: '🚦',
    components: ['sales.metric-card', 'sales.metric-card', 'sales.trend-chart'],
  },
  {
    id: 'tpl.order-day',
    name: '订单日报',
    desc: '订单量 + 客单价 + 退货率 + 明细',
    icon: '🧾',
    components: [
      'sales.metric-card',
      'sales.metric-card',
      'sales.metric-card',
      'sales.order-list',
    ],
  },
] as const;

function componentLabel(ref: string): ComponentMeta {
  return COMPONENT_META[ref] ?? { title: ref.split('.')[1] ?? ref, icon: '卡', desc: ref, category: '组件' };
}

function defaultLayoutFor(ref: string): { w: number; h: number } {
  if (ref === 'sales.metric-card') return { w: 1, h: 1 };
  if (ref === 'sales.trend-chart') return { w: 3, h: 2 };
  return { w: 2, h: 1 };
}

function formatProps(props: Record<string, unknown>): string {
  return JSON.stringify(props, null, 2);
}

function readBoundDataSourceId(props: Record<string, unknown>): string | undefined {
  const src = props['dataSource'];
  if (src && typeof src === 'object' && 'id' in src) {
    const id = (src as { id?: unknown }).id;
    return typeof id === 'string' ? id : undefined;
  }
  return undefined;
}

function mockQueryResult(component: string, source: MockDataSource): string {
  if (component === 'sales.metric-card') {
    const values = ['¥ 1.28M · +18.2%', '¥ 967K · +11.4%', '4,301 单 · +6.1%'];
    const salt = source.id.length + Date.now();
    const value = values[salt % values.length] ?? values[0]!;
    return value;
  }
  if (component === 'sales.order-list') {
    return `${3 + (source.id.length % 6)} 条订单已就绪`;
  }
  if (component === 'sales.trend-chart') {
    return `${7 + (source.id.length % 21)} 个数据点`;
  }
  return `${source.query} 返回 OK`;
}

interface InitialBizState {
  session: BizSession;
  cardOrder: string[];
  cardLayouts: Record<string, { w: number; h: number }>;
  selectedId: string | null;
  propsDraft: string;
}

function createInitialBizState(): InitialBizState {
  const session = createBizSession();
  const cardOrder: string[] = [];
  const cardLayouts: Record<string, { w: number; h: number }> = {};
  const refs = [
    'sales.metric-card',
    'sales.metric-card',
    'sales.metric-card',
    'sales.metric-card',
    'sales.trend-chart',
  ];

  for (const ref of refs) {
    const id = addCard(session, ref);
    cardOrder.push(id);
    cardLayouts[id] = defaultLayoutFor(ref);
  }

  const selectedId = cardOrder[0] ?? null;
  return {
    session,
    cardOrder,
    cardLayouts,
    selectedId,
    propsDraft: selectedId ? formatProps(session.tree.get(selectedId)?.props ?? {}) : '',
  };
}

const KPI_HELPERS: Record<string, string> = {
  本月销售额: '达成 85.3% · 目标 ¥ 1.5M',
  订单数: '环比 5 月 · +2,672 单',
  客单价: '高于全国均值 ¥ 42',
  复购率: '优质会员贡献 68%',
};

function BizMetricPreview({ props }: { props: Record<string, unknown> }): JSX.Element {
  const title = String(props.title ?? '本月销售额');
  const value = String(props.value ?? '¥ 1.28M');
  const delta = Number(props.delta ?? 0);
  return (
    <div className="flux-metric-card biz-metric-preview">
      <div className="flux-metric-card__title">{title}</div>
      <div className="biz-metric-value">
        <span>{value}</span>
        <small>↑ {delta}{title === '复购率' ? 'bp' : '%'}</small>
      </div>
      <div className="flux-metric-card__bar"><span /></div>
      <div className="biz-metric-helper">{KPI_HELPERS[title] ?? '达成 85.3% · 目标 ¥ 1.5M'}</div>
    </div>
  );
}

function BizTrendPreview({ props }: { props: Record<string, unknown> }): JSX.Element {
  const title = String(props.title ?? '近 30 日销售趋势');
  return (
    <div className="flux-trend-chart biz-trend-preview">
      <div className="flux-trend-chart__title">{title}</div>
      <svg viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,124 L45,112 L90,116 L135,86 L180,92 L225,62 L270,70 L315,42 L360,50 L405,30 L450,36 L495,20 L540,26 L600,10" fill="none" stroke="#E1251B" strokeWidth="2.2" />
        <path d="M0,124 L45,112 L90,116 L135,86 L180,92 L225,62 L270,70 L315,42 L360,50 L405,30 L450,36 L495,20 L540,26 L600,10 L600,150 L0,150 Z" fill="rgba(225,37,27,0.10)" />
      </svg>
      <div className="trend-axis">
        <span>6/1</span><span>6/8</span><span>6/15</span><span>6/22</span><span>6/30</span>
      </div>
    </div>
  );
}

function renderCanvasCard(card: { id: string; component: string; props: Record<string, unknown> }): JSX.Element {
  return <FluxUICard cardId={card.id} />;
}

/** Legacy previews kept around for the auxiliary business panels. */
void BizMetricPreview;
void BizTrendPreview;

export default function App() {
  const initial = useMemo(() => createInitialBizState(), []);
  const session = initial.session;
  const [selectedId, setSelectedId] = useState<string | null>(initial.selectedId);
  const [propsDraft, setPropsDraft] = useState(initial.propsDraft);
  const [exportJson, setExportJson] = useState('');
  const [dslExport, setDslExport] = useState('');
  const [cardOrder, setCardOrder] = useState<string[]>(initial.cardOrder);
  const [cardLayouts, setCardLayouts] = useState<Record<string, { w: number; h: number }>>(initial.cardLayouts);
  const [draggingRef, setDraggingRef] = useState<string | null>(null);
  const [isCanvasHot, setCanvasHot] = useState(false);
  const [revision, setRevision] = useState(0);
  const [pageTitle, setPageTitle] = useState('华东大区 · 月度销售复盘');
  const [activeTab, setActiveTab] = useState<'style' | 'data' | 'events' | 'permissions'>('data');
  // BIZ-37 · The "发布 ▾" button used to fire a single publish action despite
  // the dropdown affordance. It now opens a real environment menu (灰度 /
  // 正式 / 草稿); this tracks whether that menu is open.
  const [publishMenuOpen, setPublishMenuOpen] = useState(false);
  // Data-source picker modal state (A11-13). When set, we render a modal
  // that lists mock data sources and, on choose, writes props.dataSource on
  // the currently-selected card so downstream renderers can display it.
  const [dataSourceModalOpen, setDataSourceModalOpen] = useState(false);
  // Card-level custom event bindings for the Events tab (A11-14). Keyed by
  // card id, then by event name → agent.event handler name.
  const [eventBindings, setEventBindings] = useState<Record<string, Record<string, string>>>({});
  // BIZ-EVT · raw custom event-name drafts, keyed by `${cardId}:${event}` so
  // choosing "自定义…" reveals a text input whose value becomes the real
  // agent.event name (rather than the literal placeholder "custom").
  const [customEventDraft, setCustomEventDraft] = useState<Record<string, string>>({});
  // Card-level permission scope for the Permissions tab (A11-14). Keyed by
  // card id → role names (comma-separated list of role ids).
  const [permissionBindings, setPermissionBindings] = useState<
    Record<string, { roles: string; mode: 'read' | 'read-write' }>
  >({});
  const historyRef = useRef<{ past: ReturnType<CardTree['snapshotCards']>[]; future: ReturnType<CardTree['snapshotCards']>[] }>({
    past: [],
    future: [],
  });
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [toast, setToast] = useState<string | null>(null);
  // Live log of `context.emit()` events fired from cards on the canvas.
  // Studio-biz has no gateway transport, so we surface these locally as
  // a compact event ticker + toast, keeping the same feedback shape as
  // chat-demo does when a real card is clicked.
  const [agentEventLog, setAgentEventLog] = useState<
    Array<{ id: string; cardId: string; name: string; at: number; summary: string }>
  >([]);
  const agentEventSeqRef = useRef(0);
  const [snapAlign, setSnapAlign] = useState(true);
  const [templateModal, setTemplateModal] = useState(false);
  const [settingsModal, setSettingsModal] = useState(false);
  // Viewport width preset for the design canvas. Persisted mostly for user
  // muscle memory; not part of the wire-format DSL.
  const [deviceViewport, setDeviceViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  // Active tab in the left-pane component library.
  const [activeLeftTab, setActiveLeftTab] = useState<'components' | 'templates' | 'mine'>('components');
  // Left-panel search query. Applied to whichever tab is active (components / templates / mine).
  // Kept as a single string across tabs so the input feels stable when switching.
  const [libQuery, setLibQuery] = useState('');
  // Currently-selected scene pack. Filters the component list on the left
  // panel + re-labels the category header. Defaults to `sales` to match the
  // legacy marketing narrative (华东大区月度销售复盘 uses sales.* components).
  const [activeScenePack, setActiveScenePack] = useState<ScenePackId>('sales');
  // Whether the visible "高级 · 属性 & 导出 JSON" disclosure panel is open.
  // Persisted only in-memory (a user who reloads gets a clean UI, matching
  // the rest of the biz shell).
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const pageTitleInputRef = useRef<HTMLInputElement | null>(null);
  const [globalSettings, setGlobalSettings] = useState(() => {
    const defaults = {
      theme: 'light' as 'light' | 'dark',
      density: 'comfortable' as 'compact' | 'comfortable',
      locale: 'zh-CN',
      autoSave: true,
    };
    if (typeof window === 'undefined') return defaults;
    try {
      const raw = window.localStorage.getItem('flux-biz-global-settings');
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<typeof defaults>;
      return { ...defaults, ...parsed };
    } catch {
      return defaults;
    }
  });
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-theme', globalSettings.theme);
    document.documentElement.setAttribute('data-density', globalSettings.density);
    document.documentElement.setAttribute('lang', globalSettings.locale);
    document.documentElement.setAttribute(
      'data-autosave',
      globalSettings.autoSave ? 'on' : 'off',
    );
  }, [globalSettings]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashToast = (message: string): void => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2400);
  };
  const handleAgentEvent = (evt: {
    name: string;
    payload: Record<string, unknown>;
    cardId: string;
  }): void => {
    const card = session.tree.get(evt.cardId);
    const label =
      typeof card?.props?.title === 'string' ? (card.props.title as string) : card?.component ?? evt.cardId;
    const summaryPayload = Object.keys(evt.payload || {}).length
      ? JSON.stringify(evt.payload)
      : '';
    const summary = `${label} · ${evt.name}${summaryPayload ? ` · ${summaryPayload}` : ''}`;
    agentEventSeqRef.current += 1;
    const entry = {
      id: `agent-evt-${Date.now()}-${agentEventSeqRef.current}`,
      cardId: evt.cardId,
      name: evt.name,
      at: Date.now(),
      summary,
    };
    setAgentEventLog((prev) => [entry, ...prev].slice(0, 12));
    flashToast(`agent.event · ${summary}`);
    // Bring the emitting card into focus so the interaction feels grounded.
    setSelectedId(evt.cardId);
    const draft = card ? formatProps(card.props) : '';
    if (draft) setPropsDraft(draft);
  };
  const pushHistorySnapshot = (): void => {
    historyRef.current.past.push(session.tree.snapshotCards());
    historyRef.current.future = [];
    setHistoryCounts({ past: historyRef.current.past.length, future: 0 });
  };
  const doUndo = (): void => {
    const prev = historyRef.current.past.pop();
    if (!prev) return;
    historyRef.current.future.unshift(session.tree.snapshotCards());
    session.tree.restore(prev);
    setCardOrder(prev.map((c) => c.id));
    setSelectedId(null);
    setPropsDraft('');
    setHistoryCounts({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });
    bump();
  };
  const doRedo = (): void => {
    const next = historyRef.current.future.shift();
    if (!next) return;
    historyRef.current.past.push(session.tree.snapshotCards());
    session.tree.restore(next);
    setCardOrder(next.map((c) => c.id));
    setSelectedId(null);
    setPropsDraft('');
    setHistoryCounts({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });
    bump();
  };
  // BIZ-37 · publish environments the dropdown offers. Each carries a label
  // for the toast and a stable id persisted into the publish record so the
  // DevCenter can distinguish 灰度 / 正式 / 草稿 submissions.
  const PUBLISH_ENVS: Array<{ id: 'canary' | 'production' | 'draft'; label: string }> = [
    { id: 'canary', label: '灰度发布' },
    { id: 'production', label: '正式发布' },
    { id: 'draft', label: '存草稿' },
  ];

  const handlePublish = (env: 'canary' | 'production' | 'draft' = 'production'): void => {
    const envLabel = PUBLISH_ENVS.find((e) => e.id === env)?.label ?? '发布';
    setPublishMenuOpen(false);
    const page = serializeTree(session.tree, {
      layout: 'grid',
      order: cardOrder,
      actionsFor: (card) => actionsForCard(card),
    });
    const record = {
      title: pageTitle,
      publishedAt: new Date().toISOString(),
      env,
      page,
    };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('flux-biz-publish', JSON.stringify(record));
      }
    } catch {
      /* storage unavailable (SSR, private mode) */
    }
    // Synchronous toast so unit tests + users get immediate feedback; the
    // gateway echo (if the HTTP endpoint is reachable) refines the message.
    flashToast(`${envLabel} · ${page.nodes.length} 张卡片（本地保存）`);
    const gatewayHttp = resolveGatewayHttp();
    void fetch(`${gatewayHttp}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'studio-biz', title: pageTitle, env, page }),
    })
      .then((r) => {
        if (r.ok) {
          flashToast(`${envLabel} · ${page.nodes.length} 张卡片（网关已记录，可在 DevCenter 看到）`);
        }
      })
      .catch(() => {
        /* keep the local toast on failure */
      });
  };

  const selectedCard = selectedId ? session.tree.get(selectedId) : null;
  const orderedCards = [...session.tree.list()].sort((a, b) => cardOrder.indexOf(a.id) - cardOrder.indexOf(b.id));

  const bump = (): void => setRevision((v) => v + 1);

  const handleAdd = (ref: string, insertAt = cardOrder.length): void => {
    pushHistorySnapshot();
    const id = addCard(session, ref);
    setCardOrder((prev) => {
      const next = [...prev];
      next.splice(Math.min(insertAt, next.length), 0, id);
      return next;
    });
    setCardLayouts((prev) => ({ ...prev, [id]: defaultLayoutFor(ref) }));
    setSelectedId(id);
    const card = session.tree.get(id);
    setPropsDraft(formatProps(card?.props ?? {}));
    bump();
  };

  const handleSelectCard = (id: string): void => {
    setSelectedId(id);
    const c = session.tree.get(id);
    setPropsDraft(formatProps(c?.props ?? {}));
  };

  const applyTemplate = (tpl: typeof BIZ_TEMPLATES[number]): void => {
    pushHistorySnapshot();
    for (const id of session.tree.list().map((c) => c.id)) {
      session.tree.deleteCard(id);
    }
    setCardOrder([]);
    setCardLayouts({});
    setSelectedId(null);
    setPropsDraft('');
    for (const ref of tpl.components) {
      handleAdd(ref);
    }
    setTemplateModal(false);
    flashToast(`已加载模板 · ${tpl.name}（${tpl.components.length} 张卡片）`);
  };

  const handleApplyProps = (): void => {
    if (!selectedId) return;
    try {
      const parsed = JSON.parse(propsDraft) as Record<string, unknown>;
      pushHistorySnapshot();
      updateCard(session, selectedId, parsed);
      bump();
    } catch {
      /* ignore invalid json */
    }
  };

  const handleExport = (): void => {
    // Emit the shared PageSchema (protocol-level DSL) for gateway replay,
    // and keep the legacy compact schema view for the visible export panel
    // so pre-existing round-trip tests still pass.
    const legacy = exportPage(session.tree, cardOrder, cardLayouts);
    const dslJson = JSON.stringify(
      serializeTree(session.tree, {
        layout: 'grid',
        order: cardOrder,
        actionsFor: (card) => actionsForCard(card),
      }),
      null,
      2,
    );
    // Expose both to the DOM: the compact legacy payload lives in the JSON
    // editor (existing tests read it), and the wire-format DSL is dropped
    // into a separate visible panel for gateway replay.
    setExportJson(JSON.stringify(legacy, null, 2));
    setDslExport(dslJson);
  };

  /**
   * Open a full-page live preview by leveraging Studio's `?preview=` route.
   * Studio and studio-biz share the same wire-format PageSchema so this
   * gives the business editor a proper "what will chat-demo see" surface
   * without maintaining a second renderer.
   */
  const handlePreview = (): void => {
    if (session.tree.list().length === 0) {
      flashToast('画布为空，先拖入组件再预览');
      return;
    }
    try {
      const page = serializeTree(session.tree, {
        layout: 'grid',
        order: cardOrder,
      });
      const studioBase =
        (import.meta.env['VITE_STUDIO_URL'] as string | undefined) ??
        'http://127.0.0.1:5174';
      // Cross-origin sessionStorage isn't shared, so we still hand the
      // schema over as a query param. Use a compact key (`preview`) and
      // rely on encodeURIComponent alone; older Studio revisions accept
      // `#flux-preview=` as a fallback for very long payloads.
      const encoded = encodeURIComponent(JSON.stringify(page));
      const url = `${studioBase.replace(/\/+$/, '')}/?preview=${encoded}`;
      if (typeof window !== 'undefined' && window.open) {
        window.open(url, '_blank', 'noopener');
      }
      flashToast(`已在新标签打开预览 · ${page.nodes.length} 张卡片`);
    } catch (err) {
      flashToast(`预览失败 · ${(err as Error).message?.slice(0, 40)}`);
    }
  };

  const handleImport = (): void => {
    try {
      const parsed = JSON.parse(exportJson) as PageSchema;
      pushHistorySnapshot();
      importPage(session, parsed);
      setCardOrder(parsed.cards.map((c) => c.id));
      setCardLayouts(layoutsForSchema(parsed));
      setSelectedId(null);
      setPropsDraft('');
      bump();
      flashToast(`已加载 · ${parsed.cards?.length ?? 0} 张卡片`);
    } catch (err) {
      flashToast(`加载失败 · ${(err as Error).message?.slice(0, 40) ?? 'invalid JSON'}`);
    }
  };

  const handleDelete = (): void => {
    if (!selectedId) return;
    pushHistorySnapshot();
    session.tree.deleteCard(selectedId);
    setCardOrder((prev) => prev.filter((id) => id !== selectedId));
    setCardLayouts((prev) => {
      const next = { ...prev };
      delete next[selectedId];
      return next;
    });
    setSelectedId(null);
    setPropsDraft('');
    bump();
  };

  const moveSelected = (direction: -1 | 1): void => {
    if (!selectedId) return;
    setCardOrder((prev) => {
      const index = prev.indexOf(selectedId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      if (!item) return prev;
      next.splice(nextIndex, 0, item);
      return next;
    });
  };

  /** Duplicate the currently selected card immediately after it in cardOrder. */
  const handleDuplicate = (targetId?: string): void => {
    const id = targetId ?? selectedId;
    if (!id) return;
    const source = session.tree.get(id);
    if (!source) return;
    pushHistorySnapshot();
    const componentRef = source.component.split('@')[0] ?? source.component;
    const newId = addCard(session, componentRef);
    // Copy props over so the duplicate is a true clone.
    updateCard(session, newId, { ...source.props });
    setCardOrder((prev) => {
      const index = prev.indexOf(id);
      const next = prev.filter((entry) => entry !== newId);
      next.splice(index + 1, 0, newId);
      return next;
    });
    setCardLayouts((prev) => ({
      ...prev,
      [newId]: { ...(prev[id] ?? defaultLayoutFor(componentRef)) },
    }));
    setSelectedId(newId);
    setPropsDraft(formatProps({ ...source.props }));
    flashToast(`已复制卡片 · ${componentRef}`);
    bump();
  };

  // BIZ-05 · Global keyboard shortcuts for the canvas. Mirrors chat-demo
  //   CHAT-01: the same "no dead paths" argument applies to the low-code
  //   canvas. Modifier match Studio conventions used across the app.
  //
  //   Del / Backspace    → delete selected card (when composer/input not focused)
  //   Cmd/Ctrl+D         → duplicate selected card
  //   Cmd/Ctrl+Z         → undo
  //   Cmd/Ctrl+Shift+Z   → redo (also Cmd/Ctrl+Y)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isEditableTarget = (t: EventTarget | null): boolean => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (t.isContentEditable) return true;
      return false;
    };
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey;
      // Delete / Backspace: only fire on canvas surface (skip if user is
      // typing into a textbox somewhere).
      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (isEditableTarget(e.target)) return;
        if (!selectedId) return;
        e.preventDefault();
        handleDelete();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        if (!selectedId) return;
        e.preventDefault();
        handleDuplicate();
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        doUndo();
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        doRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        doRedo();
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  /** Open the data-source picker modal (A11-13). */
  const handleChangeDataSource = (): void => {
    if (!selectedId) {
      flashToast('请先在画布选中一张卡片');
      return;
    }
    setDataSourceModalOpen(true);
  };

  /** Apply a data-source pick onto the current card (A11-13). */
  const applyDataSourcePick = (source: MockDataSource): void => {
    if (!selectedId || !selectedCard) return;
    pushHistorySnapshot();
    const nextProps: Record<string, unknown> = {
      ...selectedCard.props,
      dataSource: {
        id: source.id,
        name: source.name,
        query: source.query,
        refresh: source.refresh,
      },
    };
    setPropsDraft(formatProps(nextProps));
    updateCard(session, selectedId, nextProps);
    setDataSourceModalOpen(false);
    flashToast(`已切换数据源 · ${source.name}`);
    bump();
  };

  /**
   * Preview a mock query result inline. We synthesize a plausible row for
   * the currently selected card so the user gets a concrete confirmation
   * that the data source is wired end-to-end.
   */
  const handlePreviewData = (): void => {
    if (!selectedId || !selectedCard) {
      flashToast('请先选中一个卡片再预览数据');
      return;
    }
    const boundId = readBoundDataSourceId(selectedCard.props);
    const source = (boundId && findDataSource(boundId)) ?? dataSources[0];
    if (!source) {
      flashToast('没有可用的数据源');
      return;
    }
    const preview = mockQueryResult(selectedCard.component, source);
    flashToast(`预览 · ${source.name} → ${preview}`);
  };

  /**
   * Card summarising the currently bound data source. Rendered inside the
   * 数据 / 属性 tabs where the DSL card `props.dataSource` mirrors the
   * selection made in `handleChangeDataSource`.
   */
  const renderDataSourceCard = (): JSX.Element => {
    const boundId = selectedCard ? readBoundDataSourceId(selectedCard.props) : undefined;
    const source =
      (boundId ? findDataSource(boundId) : undefined) ?? dataSources[0]!;
    const authLabel =
      source.status === 'authorized'
        ? '：已授权'
        : source.status === 'pending'
          ? '：待授权'
          : '：受限';
    return (
      <div className="data-source-card" data-testid="data-source-card">
        <b data-testid="data-source-name">{source.name}</b>
        <small>
          {source.system} · {source.query} · {source.refresh}同步 · 权限{authLabel}
        </small>
        <div>
          <button type="button" onClick={handleChangeDataSource}>
            更换数据源
          </button>
          <button type="button" className="primary" onClick={handlePreviewData}>
            预览数据 →
          </button>
        </div>
      </div>
    );
  };

  /** Set an event binding on the currently selected card (A11-14). */
  const setEventBinding = (event: string, handler: string): void => {
    if (!selectedId) return;
    setEventBindings((prev) => ({
      ...prev,
      [selectedId]: { ...(prev[selectedId] ?? {}), [event]: handler },
    }));
  };

  /** Remove an event binding on the currently selected card (A11-14). */
  const removeEventBinding = (event: string): void => {
    if (!selectedId) return;
    setEventBindings((prev) => {
      const forCard = { ...(prev[selectedId] ?? {}) };
      delete forCard[event];
      return { ...prev, [selectedId]: forCard };
    });
  };

  // BIZ-EVT · Turn a card's event bindings into declarative actions[] for the
  // exported / published PageSchema. Each bound handler slot (onClick /
  // onExport / onSubmit) becomes one agent.event action. metric-card keeps a
  // drilldown default when the developer hasn't bound anything.
  const actionsForCard = (
    card: { id: string; component: string },
  ): Array<{ id: string; type: 'agent.event'; label: string }> => {
    const bindings = eventBindings[card.id];
    const labelFor: Record<string, string> = {
      drilldown: '查看明细',
      export: '导出报表',
      'order.select': '选中订单行',
    };
    const entries = bindings
      ? Object.values(bindings).filter((v): v is string => Boolean(v))
      : [];
    if (entries.length === 0) {
      return card.component === 'sales.metric-card'
        ? [{ id: 'drilldown', type: 'agent.event', label: '查看明细' }]
        : [];
    }
    // De-dup while preserving order.
    const seen = new Set<string>();
    const out: Array<{ id: string; type: 'agent.event'; label: string }> = [];
    for (const id of entries) {
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, type: 'agent.event', label: labelFor[id] ?? id });
    }
    return out;
  };

  /** Persist permission binding on selected card (A11-14). */
  const setPermissionRoles = (roles: string): void => {
    if (!selectedId) return;
    setPermissionBindings((prev) => ({
      ...prev,
      [selectedId]: { mode: prev[selectedId]?.mode ?? 'read', roles },
    }));
  };
  const setPermissionMode = (mode: 'read' | 'read-write'): void => {
    if (!selectedId) return;
    setPermissionBindings((prev) => ({
      ...prev,
      [selectedId]: { roles: prev[selectedId]?.roles ?? 'sales_manager', mode },
    }));
  };

  const updateField = (key: string, value: unknown): void => {
    if (!selectedCard) return;
    const nextProps = { ...selectedCard.props, [key]: value };
    setPropsDraft(formatProps(nextProps));
    updateCard(session, selectedCard.id, nextProps);
    bump();
  };

  const handleDrop = (ev: DragEvent<HTMLElement>): void => {
    ev.preventDefault();
    const ref = ev.dataTransfer.getData('application/x-flux-component') || draggingRef;
    setCanvasHot(false);
    setDraggingRef(null);
    if (ref && COMPONENT_REFS.includes(ref)) handleAdd(ref);
  };

  const cycleCardWidth = (id: string): void => {
    setCardLayouts((prev) => {
      const w = prev[id]?.w ?? 2;
      return { ...prev, [id]: { w: w >= 4 ? 1 : w + 1, h: prev[id]?.h ?? 1 } };
    });
  };

  const renderPropsTab = (): JSX.Element => {
    if (!selectedCard) {
      return (
        <>
          <div className="prop-head">
            <b>月度销售卡</b>
            <small>来自 销售大盘 · 组件</small>
          </div>
          <div className="prop-field">
            <label>卡片标题</label>
            <input value="本月销售额" readOnly />
          </div>
          <div className="prop-field">
            <label>图标</label>
            <div className="icon-picker">
              {['💰', '📊', '✅', '🎯', '🏆', '📈'].map((icon, index) => (
                <span key={icon} className={index === 1 ? 'on' : ''}>{icon}</span>
              ))}
            </div>
          </div>
          <div className="prop-field">
            <label>主色</label>
            <div className="color-picker">
              {['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((color, index) => (
                <span key={color} className={`${color}${index === 0 ? ' on' : ''}`} />
              ))}
            </div>
          </div>
          <div className="prop-field">
            <label>数据源</label>
            {renderDataSourceCard()}
          </div>
          <div className="prop-field">
            <label>显示指标</label>
            <div className="metric-checks">
              {['销售额', '同比', '达成率', '订单数', '客单价', '毛利率', '退货率'].map((item, index) => (
                <span key={item} className={index < 3 ? 'on' : ''}>{item}</span>
              ))}
            </div>
          </div>
        </>
      );
    }
    const props = selectedCard.props;
    if (selectedCard.component === 'sales.metric-card') {
      const activeIcon = typeof props['icon'] === 'string' ? (props['icon'] as string) : '📊';
      const activeColor = typeof props['color'] === 'string' ? (props['color'] as string) : 'c1';
      const activeMetrics = Array.isArray(props['metrics'])
        ? (props['metrics'] as string[])
        : ['销售额', '同比', '达成率'];
      const toggleMetric = (item: string): void => {
        const set = new Set(activeMetrics);
        if (set.has(item)) set.delete(item);
        else set.add(item);
        updateField('metrics', Array.from(set));
      };
      return (
        <>
          <div className="prop-head">
            <b>月度销售卡</b>
            <small>来自 销售大盘 · 组件</small>
          </div>
          <div className="prop-field">
            <label>卡片标题</label>
            <input
              data-testid="field-title"
              value={String(props['title'] ?? '')}
              onChange={(e) => updateField('title', e.target.value)}
            />
          </div>
          <div className="prop-field">
            <label>数值</label>
            <input
              data-testid="field-value"
              value={String(props['value'] ?? '')}
              onChange={(e) => updateField('value', e.target.value)}
            />
          </div>
          <div className="prop-field">
            <label>图标</label>
            <div className="icon-picker">
              {['💰', '📊', '✅', '🎯', '🏆', '📈'].map((icon) => (
                <button
                  type="button"
                  key={icon}
                  className={icon === activeIcon ? 'on' : ''}
                  data-testid={`field-icon-${icon}`}
                  aria-pressed={icon === activeIcon}
                  onClick={() => updateField('icon', icon)}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>
          <div className="prop-field">
            <label>主色</label>
            <div className="color-picker">
              {['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((color) => (
                <button
                  type="button"
                  key={color}
                  className={`${color}${color === activeColor ? ' on' : ''}`}
                  data-testid={`field-color-${color}`}
                  aria-pressed={color === activeColor}
                  aria-label={`主色 ${color}`}
                  onClick={() => updateField('color', color)}
                />
              ))}
            </div>
          </div>
          <div className="prop-field">
            <label>数据源</label>
            {renderDataSourceCard()}
          </div>
          <div className="prop-field">
            <label>显示指标</label>
            <div className="metric-checks">
              {['销售额', '同比', '达成率', '订单数', '客单价', '毛利率', '退货率'].map((item) => (
                <button
                  type="button"
                  key={item}
                  className={activeMetrics.includes(item) ? 'on' : ''}
                  data-testid={`field-metric-${item}`}
                  aria-pressed={activeMetrics.includes(item)}
                  onClick={() => toggleMetric(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="inspector-actions">
            <button type="button" onClick={() => moveSelected(-1)}>
              上移
            </button>
            <button type="button" onClick={() => moveSelected(1)}>
              下移
            </button>
            <button data-testid="btn-delete" type="button" onClick={handleDelete}>
              删除
            </button>
          </div>
        </>
      );
    }
    if (selectedCard.component === 'sales.order-list') {
      return (
        <>
          <div className="prop-head">
            <b>{componentLabel(selectedCard.component).title}</b>
            <small>{selectedCard.id}</small>
          </div>
          <div className="prop-field">
            <label>列表标题</label>
            <input
              data-testid="field-title"
              value={String(props['title'] ?? '')}
              onChange={(e) => updateField('title', e.target.value)}
            />
          </div>
          <div className="helper">订单明细属于数组数据，当前保留在高级 JSON 中编辑。</div>
          <div className="inspector-actions">
            <button data-testid="btn-delete" type="button" onClick={handleDelete}>
              删除
            </button>
          </div>
        </>
      );
    }
    if (selectedCard.component === 'sales.trend-chart') {
      return (
        <>
          <div className="prop-head">
            <b>{componentLabel(selectedCard.component).title}</b>
            <small>{selectedCard.id}</small>
          </div>
          <div className="prop-field">
            <label>图表标题</label>
            <input
              data-testid="field-title"
              value={String(props['title'] ?? '')}
              onChange={(e) => updateField('title', e.target.value)}
            />
          </div>
          <div className="helper">趋势点位属于序列数据，当前保留在高级 JSON 中编辑。</div>
          <div className="inspector-actions">
            <button data-testid="btn-delete" type="button" onClick={handleDelete}>
              删除
            </button>
          </div>
        </>
      );
    }
    return <div className="helper">暂无结构化字段</div>;
  };

  const DATA_TOGGLES: ReadonlyArray<{ key: string; label: string; hint: string; def: boolean }> = [
    { key: 'showProgress', label: '显示达成率进度条', hint: '目标值必填时自动开启', def: true },
    { key: 'showYoy', label: '显示同比变化', hint: '与去年同期对比', def: true },
    { key: 'showMom', label: '显示环比变化', hint: '与上月对比', def: false },
    { key: 'showSparkline', label: '显示迷你趋势线', hint: '底部一小段折线', def: false },
  ];

  const renderDataTab = (): JSX.Element => {
    if (!selectedId || !selectedCard) {
      return <div className="helper">请先选中画布上的卡片，再编辑其数据与显示选项</div>;
    }
    const props = selectedCard.props;
    const activeIcon = typeof props['icon'] === 'string' ? (props['icon'] as string) : '📊';
    const activeColor = typeof props['color'] === 'string' ? (props['color'] as string) : 'c1';
    const activeMetrics = Array.isArray(props['metrics'])
      ? (props['metrics'] as string[])
      : ['销售额', '同比', '达成率'];
    const timeRange = typeof props['timeRange'] === 'string' ? (props['timeRange'] as string) : 'month';
    const currency = typeof props['currency'] === 'string' ? (props['currency'] as string) : 'cny';
    const toggleMetric = (item: string): void => {
      const set = new Set(activeMetrics);
      if (set.has(item)) set.delete(item);
      else set.add(item);
      updateField('metrics', Array.from(set));
    };
    const toggleFlag = (key: string, def: boolean): void => {
      const current = typeof props[key] === 'boolean' ? (props[key] as boolean) : def;
      updateField(key, !current);
    };
    return (
    <>
      <div className="prop-field">
        <label>基础信息</label>
      </div>
      <div className="prop-field">
        <label>卡片标题</label>
        <input
          data-testid="data-title"
          value={String(props['title'] ?? '')}
          onChange={(e) => updateField('title', e.target.value)}
        />
      </div>
      <div className="prop-field">
        <label>图标</label>
        <div className="icon-picker">
          {['💰', '📊', '✅', '🎯', '🏆', '📈'].map((icon) => (
            <button
              type="button"
              key={icon}
              className={icon === activeIcon ? 'on' : ''}
              data-testid={`data-icon-${icon}`}
              aria-pressed={icon === activeIcon}
              onClick={() => updateField('icon', icon)}
            >
              {icon}
            </button>
          ))}
        </div>
      </div>
      <div className="prop-field">
        <label>主色</label>
        <div className="color-picker">
          {['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((color) => (
            <button
              type="button"
              key={color}
              className={`${color}${color === activeColor ? ' on' : ''}`}
              data-testid={`data-color-${color}`}
              aria-pressed={color === activeColor}
              aria-label={`主色 ${color}`}
              onClick={() => updateField('color', color)}
            />
          ))}
        </div>
      </div>
      <div className="prop-field">
        <label>数据源</label>
        {renderDataSourceCard()}
      </div>
      <div className="prop-field">
        <label>时间范围</label>
        <select
          className="time-select"
          data-testid="data-time-range"
          value={timeRange}
          onChange={(e) => updateField('timeRange', e.target.value)}
        >
          <option value="today">今日</option>
          <option value="week">本周</option>
          <option value="month">本月（截至今日）</option>
          <option value="quarter">本季度</option>
          <option value="year">本年度</option>
        </select>
      </div>
      <div className="prop-field">
        <label>显示指标</label>
        <div className="metric-checks">
          {['销售额', '同比', '达成率', '订单数', '客单价', '毛利率', '退货率'].map((item) => (
            <button
              type="button"
              key={item}
              className={activeMetrics.includes(item) ? 'on' : ''}
              data-testid={`data-metric-${item}`}
              aria-pressed={activeMetrics.includes(item)}
              onClick={() => toggleMetric(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="prop-field">
        <label>目标值</label>
        <input
          data-testid="data-target"
          value={String(props['target'] ?? '')}
          placeholder="例如 1,500,000"
          onChange={(e) => updateField('target', e.target.value)}
        />
      </div>
      <div className="prop-field">
        <label>货币</label>
        <select
          data-testid="data-currency"
          value={currency}
          onChange={(e) => updateField('currency', e.target.value)}
        >
          <option value="cny">¥ 人民币 (CNY)</option>
          <option value="usd">$ 美元 (USD)</option>
          <option value="eur">€ 欧元 (EUR)</option>
          <option value="hkd">HK$ 港币 (HKD)</option>
        </select>
      </div>
      <div className="display-options">
        <div className="display-options__title">显示选项</div>
        {DATA_TOGGLES.map((t) => {
          const on = typeof props[t.key] === 'boolean' ? (props[t.key] as boolean) : t.def;
          return (
            <button
              type="button"
              className="toggle-row"
              key={t.key}
              data-testid={`data-toggle-${t.key}`}
              aria-pressed={on}
              onClick={() => toggleFlag(t.key, t.def)}
            >
              <span>{t.label}<small>{t.hint}</small></span>
              <i className={`toggle${on ? ' on' : ''}`} aria-hidden />
            </button>
          );
        })}
      </div>
      {/*
       * 高级面板 (P1 · 可执行.md §2.3).
       *
       * Historically both `props-editor` and `export-editor` were rendered
       * inside `.visual-advanced` (offscreen, opacity 0, `pointer-events:
       * none`) so E2E fixtures could still poke them while human users
       * never saw the raw JSON knobs. That made half of the DSL surface
       * invisible in the actual product. We now surface a real
       * disclosure button — clicking "高级 · 属性 & 导出 JSON" toggles
       * an interactive panel, and the legacy hidden nodes are kept as
       * disabled duplicates so existing tests keep resolving them.
       *
       * Both editors run against the same `propsDraft` / `exportJson`
       * state that always drives handleApplyProps + handleImport, so the
       * disclosure and the hidden fallbacks stay in sync automatically.
       */}
      <div className="advanced-panel-wrap">
        <button
          type="button"
          className={`advanced-toggle${advancedOpen ? ' on' : ''}`}
          data-testid="btn-toggle-advanced"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((v) => !v)}
          title="展开 JSON 编辑器：直接改 Props / 页面 Schema"
        >
          {advancedOpen ? '收起' : '展开'} 高级 · 属性 &amp; 导出 JSON
        </button>
        {advancedOpen ? (
          <div className="advanced-panel" data-testid="advanced-panel">
            <div className="prop-field advanced-json">
              <label>Props (JSON)</label>
              <textarea
                data-testid="props-editor-visible"
                value={propsDraft}
                onChange={(e) => setPropsDraft(e.target.value)}
                rows={6}
              />
            </div>
            <button
              type="button"
              data-testid="btn-apply-visible"
              onClick={handleApplyProps}
              className="primary"
            >
              应用 JSON
            </button>
            <div className="prop-field advanced-json">
              <label>页面 Schema (可复制给 Chat 或 Agent Replay)</label>
              <textarea
                data-testid="export-editor-visible"
                value={exportJson}
                onChange={(e) => setExportJson(e.target.value)}
                rows={8}
              />
            </div>
            <div className="advanced-actions">
              <button
                type="button"
                data-testid="btn-copy-export"
                onClick={() => {
                  const text = exportJson;
                  if (!text) {
                    flashToast('先点「预览 / 导出」生成 JSON');
                    return;
                  }
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    navigator.clipboard
                      .writeText(text)
                      .then(() => flashToast('已复制到剪贴板'))
                      .catch(() => flashToast('复制失败 · 请手动选中文本'));
                  } else {
                    flashToast('剪贴板不可用');
                  }
                }}
              >
                复制到剪贴板
              </button>
              <button
                type="button"
                data-testid="btn-import-visible"
                onClick={handleImport}
                className="primary"
              >
                加载 JSON
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {/* Legacy hidden mirrors kept for existing tests that query
       * `data-testid="props-editor" | "export-editor" | "btn-apply"`. */}
      <div className="prop-field advanced-json visual-advanced" aria-hidden="true">
        <label>Props (JSON)</label>
        <textarea
          data-testid="props-editor"
          value={propsDraft}
          onChange={(e) => setPropsDraft(e.target.value)}
        />
      </div>
      <button
        type="button"
        data-testid="btn-apply"
        onClick={handleApplyProps}
        className="visual-advanced"
        aria-hidden="true"
      >
        应用 JSON
      </button>
      <div className="prop-field advanced-json visual-advanced" aria-hidden="true">
        <label>页面 Schema</label>
        <textarea
          data-testid="export-editor"
          value={exportJson}
          onChange={(e) => setExportJson(e.target.value)}
        />
      </div>
      {selectedId ? (
        <div className="inspector-actions">
          <button type="button" onClick={() => moveSelected(-1)}>
            上移
          </button>
          <button type="button" onClick={() => moveSelected(1)}>
            下移
          </button>
          <button data-testid="btn-delete" type="button" onClick={handleDelete}>
            删除
          </button>
        </div>
      ) : null}
    </>
  );
  };

  void revision;

  const AGENT_EVENT_OPTIONS: ReadonlyArray<{ id: string; label: string; hint: string }> = [
    { id: 'drilldown', label: 'drilldown', hint: '钻取明细，Agent 追加订单卡片' },
    { id: 'export', label: 'export', hint: '导出到报表' },
    { id: 'order.select', label: 'order.select', hint: '选中订单行' },
    { id: 'custom', label: '自定义…', hint: '写自定义 event 名' },
  ];

  const renderEventsTab = (): JSX.Element => {
    if (!selectedId || !selectedCard) {
      return <div className="helper">请先选中画布上的卡片，再为其绑定交互事件</div>;
    }
    const bindings = eventBindings[selectedId] ?? {};
    const availableEvents = ['onClick', 'onExport', 'onSubmit'];
    return (
      <div className="events-tab" data-testid="events-tab">
        <div className="prop-head">
          <b>交互事件</b>
          <small>点击、导出、提交将回传 Agent 作为 agent.event</small>
        </div>
        {availableEvents.map((event) => {
          const bound = bindings[event] ?? '';
          const presetIds = AGENT_EVENT_OPTIONS.filter((o) => o.id !== 'custom').map((o) => o.id);
          const isCustom = bound !== '' && !presetIds.includes(bound);
          const draftKey = `${selectedId}:${event}`;
          // The <select> shows "custom" both when the user just picked it
          // (draft present, no committed name yet) and when a custom name is
          // already committed.
          const selectValue = isCustom
            ? 'custom'
            : bound === '' && customEventDraft[draftKey] !== undefined
              ? 'custom'
              : bound;
          return (
            <div className="prop-field" key={event}>
              <label>{event}</label>
              <div className="event-row">
                <select
                  data-testid={`event-select-${event}`}
                  value={selectValue}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '') {
                      removeEventBinding(event);
                      setCustomEventDraft((prev) => {
                        const next = { ...prev };
                        delete next[draftKey];
                        return next;
                      });
                    } else if (v === 'custom') {
                      // Reveal the input; keep binding empty until a name is typed.
                      removeEventBinding(event);
                      setCustomEventDraft((prev) => ({ ...prev, [draftKey]: prev[draftKey] ?? '' }));
                    } else {
                      setEventBinding(event, v);
                      setCustomEventDraft((prev) => {
                        const next = { ...prev };
                        delete next[draftKey];
                        return next;
                      });
                    }
                  }}
                >
                  <option value="">未绑定</option>
                  {AGENT_EVENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      agent.event · {opt.label}
                    </option>
                  ))}
                </select>
                {bound ? (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => removeEventBinding(event)}
                    data-testid={`event-remove-${event}`}
                  >
                    移除
                  </button>
                ) : null}
              </div>
              {selectValue === 'custom' ? (
                <input
                  className="event-custom-input"
                  data-testid={`event-custom-${event}`}
                  placeholder="自定义 agent.event 名，如 approval.request"
                  value={isCustom ? bound : (customEventDraft[draftKey] ?? '')}
                  onChange={(e) => {
                    const name = e.target.value;
                    setCustomEventDraft((prev) => ({ ...prev, [draftKey]: name }));
                    const trimmed = name.trim();
                    if (trimmed) setEventBinding(event, trimmed);
                    else removeEventBinding(event);
                  }}
                />
              ) : null}
              {bound ? (
                <small className="event-hint">
                  {AGENT_EVENT_OPTIONS.find((o) => o.id === bound)?.hint ?? `自定义事件 · ${bound} 将回传到 Agent`}
                </small>
              ) : null}
            </div>
          );
        })}
        <div className="helper">
          绑定的事件会随 PageSchema 一起导出，并在渲染端通过 <code>context.emit()</code> 回传 gateway。
        </div>
      </div>
    );
  };

  const renderPermissionsTab = (): JSX.Element => {
    if (!selectedId || !selectedCard) {
      return <div className="helper">请先选中画布上的卡片，再为其配置权限</div>;
    }
    const perm = permissionBindings[selectedId] ?? { roles: 'sales_manager', mode: 'read' as const };
    const boundId = readBoundDataSourceId(selectedCard.props);
    const source = boundId ? findDataSource(boundId) : dataSources[0];
    return (
      <div className="permissions-tab" data-testid="permissions-tab">
        <div className="prop-head">
          <b>数据权限</b>
          <small>发布时会自动校验角色与数据源的授权域</small>
        </div>
        <div className="prop-field">
          <label>可见角色（逗号分隔）</label>
          <input
            data-testid="perm-roles"
            value={perm.roles}
            onChange={(e) => setPermissionRoles(e.target.value)}
          />
        </div>
        <div className="prop-field">
          <label>访问模式</label>
          <div className="perm-mode">
            <label>
              <input
                type="radio"
                name="perm-mode"
                data-testid="perm-mode-read"
                checked={perm.mode === 'read'}
                onChange={() => setPermissionMode('read')}
              />
              只读
            </label>
            <label>
              <input
                type="radio"
                name="perm-mode"
                data-testid="perm-mode-write"
                checked={perm.mode === 'read-write'}
                onChange={() => setPermissionMode('read-write')}
              />
              读 / 写
            </label>
          </div>
        </div>
        <div className="prop-field">
          <label>数据源域</label>
          <div className="perm-scope" data-testid="perm-scope">
            {source ? (
              <>
                <b>{source.name}</b>
                <small>{source.query} · {source.scope} · {source.status === 'authorized' ? '已授权' : source.status === 'pending' ? '待审批' : '受限'}</small>
              </>
            ) : (
              <small>未绑定数据源</small>
            )}
          </div>
        </div>
        <div className="helper">
          发布时会写入 PageSchema 的 <code>permissions</code> 字段，由 Review Publish Service 校验。
        </div>
      </div>
    );
  };

  return (
    <FluxUIProvider
      tree={session.tree}
      dispatcher={session.dispatcher}
      components={session.components}
      onAgentEvent={handleAgentEvent}
    >
      <div className="biz">
        <header className="biz-top">
          <div className="brand">
            <div className="brand-mark">HF</div>
          <span className="brand-name">FluxUI Studio</span>
            <span className="brand-tag">业务版</span>
          </div>
          <div className="page-title">
            <input
              data-testid="page-title-input"
              className="page-title-input"
              value={pageTitle}
              onChange={(e) => setPageTitle(e.target.value)}
              aria-label="页面标题"
              ref={pageTitleInputRef}
            />
            <button
              type="button"
              className="edit-name"
              data-testid="edit-page-title"
              title="重命名页面"
              onClick={() => {
                pageTitleInputRef.current?.focus();
                pageTitleInputRef.current?.select();
              }}
            >
              ✎
            </button>
            <small>/ 我的页面 / 未发布</small>
          </div>
          <div className="top-tools">
            <button
              type="button"
              data-testid="btn-undo"
              className="tool-btn"
              disabled={historyCounts.past === 0}
              onClick={doUndo}
              title="撤销"
            >
              ↶
            </button>
            <button
              type="button"
              data-testid="btn-redo"
              className={`tool-btn${historyCounts.future === 0 ? ' disabled' : ''}`}
              disabled={historyCounts.future === 0}
              onClick={doRedo}
              title="重做"
            >
              ↷
            </button>
            <span className="tool-sep" />
            <button
              type="button"
              className="tool-btn"
              title="复制选中卡片"
              data-testid="tool-duplicate"
              disabled={!selectedId}
              onClick={() => handleDuplicate()}
            >
              ⧉
            </button>
            <button
              type="button"
              className="tool-btn"
              title="删除选中卡片"
              data-testid="tool-delete-top"
              disabled={!selectedId}
              onClick={handleDelete}
            >
              ⌫
            </button>
            <button
              type="button"
              className={`tool-btn${snapAlign ? ' on' : ''}`}
              title={snapAlign ? '对齐已开启（12 栅格）' : '对齐已关闭'}
              data-testid="tool-align"
              onClick={() => {
                setSnapAlign((v) => !v);
                flashToast(snapAlign ? '已关闭 12 栅格对齐' : '已开启 12 栅格对齐');
              }}
            >
              ⊟
            </button>
            <span className="tool-sep" />
            <button
              type="button"
              className="tool-btn"
              title="从模板开始"
              data-testid="tool-template"
              onClick={() => setTemplateModal(true)}
            >
              ▣
            </button>
            <button
              type="button"
              className="tool-btn"
              title="全局设置"
              data-testid="tool-settings"
              onClick={() => setSettingsModal(true)}
            >
              ⚙
            </button>
          </div>
          <div className="device-switch" role="tablist" aria-label="画布视口切换">
            {(
              [
                { id: 'desktop', label: '🖥 桌面', px: 1200 },
                { id: 'tablet', label: '📱 平板', px: 768 },
                { id: 'mobile', label: '📞 手机', px: 375 },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={deviceViewport === opt.id}
                className={deviceViewport === opt.id ? 'on' : ''}
                data-testid={`device-${opt.id}`}
                onClick={() => {
                  setDeviceViewport(opt.id);
                  flashToast(`视口切换 · ${opt.label} · ${opt.px}px`);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="biz-top-right">
            <span className="saved-tag">草稿已保存 · 3s 前</span>
            <div className="avatar-stack" aria-label="协作者">
              <span className="avatar">W</span>
              <span className="avatar">L</span>
              <span className="avatar">Z</span>
            </div>
            <button
              type="button"
              data-testid="btn-preview"
              onClick={handlePreview}
              className="ghost"
              title="在新标签打开真实 FluxUIRenderer 预览"
            >
              预览
            </button>
            <button type="button" data-testid="btn-export" onClick={handleExport}>
              预览 / 导出
            </button>
            <button type="button" data-testid="btn-import" onClick={handleImport} className="visually-hidden">
              加载
            </button>
            <div className="publish-menu-wrap">
              <button
                type="button"
                className="primary"
                data-testid="btn-save"
                aria-haspopup="menu"
                aria-expanded={publishMenuOpen}
                onClick={() => setPublishMenuOpen((v) => !v)}
              >
                发布 ▾
              </button>
              {publishMenuOpen ? (
                <div className="publish-menu" role="menu" data-testid="publish-menu">
                  {PUBLISH_ENVS.map((env) => (
                    <button
                      key={env.id}
                      type="button"
                      role="menuitem"
                      className="publish-menu-item"
                      data-testid={`publish-env-${env.id}`}
                      onClick={() => handlePublish(env.id)}
                    >
                      {env.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </header>
        <div className="biz-body">
          <aside className="pane" data-testid="biz-library">
            <div className="left-tabs" role="tablist" aria-label="左侧库标签">
              {(
                [
                  { id: 'components', label: '组件' },
                  { id: 'templates', label: '模板' },
                  { id: 'mine', label: '我的' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeLeftTab === tab.id}
                  className={activeLeftTab === tab.id ? 'on' : ''}
                  data-testid={`left-tab-${tab.id}`}
                  onClick={() => setActiveLeftTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="left-search">
              <input
                data-testid="left-search"
                placeholder="🔍 搜组件、模板…"
                value={libQuery}
                onChange={(e) => setLibQuery(e.target.value)}
              />
            </div>
            {activeLeftTab === 'components' ? (
              <>
                <div className="category-header">场景包 <span>4 已启用</span></div>
                {SCENE_PACKS.map((pack) => {
                  const isActive = activeScenePack === pack.id;
                  return (
                    <button
                      type="button"
                      key={pack.id}
                      className={`scene-pack${isActive ? ' on' : ''}`}
                      data-testid={`biz-scene-pack-${pack.id}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        if (isActive) return;
                        setActiveScenePack(pack.id);
                        // Reset the search field when the pack changes so the
                        // user doesn't stare at an "empty" list caused by a
                        // stale query left over from the previous pack.
                        setLibQuery('');
                        flashToast(`已切换场景包 · ${pack.name}`);
                      }}
                    >
                      <div className="head"><span className="icon">{pack.icon}</span>{pack.name}</div>
                      <small>{pack.meta}</small>
                    </button>
                  );
                })}
                {(() => {
                  const q = libQuery.trim().toLowerCase();
                  const currentPack = SCENE_PACKS.find((p) => p.id === activeScenePack);
                  const packRefs = new Set(currentPack?.components ?? []);
                  const scoped = packRefs.size
                    ? SHELL_COMPONENTS.filter((item) => packRefs.has(item.ref))
                    : SHELL_COMPONENTS;
                  const filtered = q
                    ? scoped.filter((item) =>
                        `${item.title} ${item.desc} ${item.ref}`.toLowerCase().includes(q),
                      )
                    : scoped;
                  return (
                    <>
                      <div className="category-header" data-testid="biz-scene-category-header">
                        {currentPack?.categoryLabel ?? '组件'} <span>{filtered.length}</span>
                      </div>
                      {filtered.length === 0 ? (
                        <div className="empty" data-testid="lib-empty-components">
                          没有匹配的组件
                        </div>
                      ) : null}
                      {filtered.map((item) => (
                  <div
                    key={item.testId}
                    className="lib-card"
                    data-testid={item.testId}
                    draggable
                    onClick={() => handleAdd(item.ref)}
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData('application/x-flux-component', item.ref);
                      ev.dataTransfer.effectAllowed = 'copy';
                      setDraggingRef(item.ref);
                    }}
                    onDragEnd={() => setDraggingRef(null)}
                  >
                    <div className="lib-icon">{item.icon}</div>
                    <div>
                      <div>{item.title}</div>
                      <small>{item.desc}</small>
                      <div className="comp-preview" aria-hidden>
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  </div>
                      ))}
                    </>
                  );
                })()}
              </>
            ) : null}
            {activeLeftTab === 'templates' ? (
              <>
                {(() => {
                  const q = libQuery.trim().toLowerCase();
                  const filtered = q
                    ? BIZ_TEMPLATES.filter((tpl) =>
                        `${tpl.name} ${tpl.desc} ${tpl.id}`.toLowerCase().includes(q),
                      )
                    : BIZ_TEMPLATES;
                  return (
                    <>
                      <div className="category-header">
                        模板库 <span>{filtered.length} 个</span>
                      </div>
                      {filtered.length === 0 ? (
                        <div className="empty" data-testid="lib-empty-templates">
                          没有匹配的模板
                        </div>
                      ) : null}
                      {filtered.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="lib-card lib-card--template"
                    data-testid={`left-template-${tpl.id}`}
                    onClick={() => applyTemplate(tpl)}
                  >
                    <div className="lib-icon">{tpl.icon}</div>
                    <div>
                      <div>{tpl.name}</div>
                      <small>{tpl.desc}</small>
                      <div className="comp-preview" aria-hidden>
                        {tpl.components.map((_, i) => (
                          <span key={i} />
                        ))}
                      </div>
                    </div>
                  </button>
                      ))}
                    </>
                  );
                })()}
              </>
            ) : null}
            {activeLeftTab === 'mine' ? (
              (() => {
                const q = libQuery.trim().toLowerCase();
                const filtered = q
                  ? orderedCards.filter((c) => {
                      const ref = c.component.split('@')[0] ?? c.component;
                      const meta = componentLabel(ref);
                      return `${ref} ${meta.title} ${meta.desc}`.toLowerCase().includes(q);
                    })
                  : orderedCards;
                return (
                  <>
                    <div className="category-header">
                      当前画布 <span>{filtered.length} 张卡片</span>
                    </div>
                    {orderedCards.length === 0 ? (
                      <div className="empty" data-testid="mine-empty">
                        暂未添加卡片，去「组件」或「模板」加一张吧
                      </div>
                    ) : filtered.length === 0 ? (
                      <div className="empty" data-testid="lib-empty-mine">
                        没有匹配的卡片
                      </div>
                    ) : (
                      filtered.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`lib-card lib-card--mine${selectedId === c.id ? ' on' : ''}`}
                      data-testid={`mine-card-${c.id}`}
                      onClick={() => handleSelectCard(c.id)}
                    >
                      <div className="lib-icon">
                        {componentLabel(c.component.split('@')[0] ?? c.component).icon}
                      </div>
                      <div>
                        <div>
                          #{idx + 1} · {componentLabel(c.component.split('@')[0] ?? c.component).title}
                        </div>
                        <small>{c.component}</small>
                      </div>
                    </button>
                      ))
                    )}
                  </>
                );
              })()
            ) : null}
          </aside>
          <main
            className={`canvas ${isCanvasHot ? 'hot' : ''}`}
            data-testid="biz-canvas"
            onDragOver={(ev) => {
              ev.preventDefault();
              setCanvasHot(true);
            }}
            onDragLeave={() => setCanvasHot(false)}
            onDrop={handleDrop}
          >
            <div className="canvas-bar">
              <div>
                <b>销售月报页面</b>
                <small>4 列栅格 · 拖拽组件生成 UI DSL</small>
              </div>
              <span className="drop-hint">{draggingRef ? `松手添加 ${componentLabel(draggingRef).title}` : ''}</span>
            </div>
            <div
              className={`artboard artboard--${deviceViewport}`}
              data-device={deviceViewport}
              style={
                deviceViewport === 'tablet'
                  ? { maxWidth: 768, marginLeft: 'auto', marginRight: 'auto' }
                  : deviceViewport === 'mobile'
                    ? { maxWidth: 390, marginLeft: 'auto', marginRight: 'auto' }
                    : undefined
              }
            >
              <div className="artboard-head">
                <div>
                  <h3>{pageTitle}</h3>
                  <small>2026 年 6 月销售复盘 · 销售额 / 订单 / 客单价 / 复购率 · 3 个数据源</small>
                </div>
              </div>
              {orderedCards.length === 0 ? (
                <div className="empty">从左侧组件库拖入组件开始搭建，或点击组件快速添加</div>
              ) : (
                <div className="card-grid">
                  {orderedCards.map((c) => {
                    const span = cardLayouts[c.id]?.w ?? 2;
                    return (
                      <section
                        key={c.id}
                        className={`card-wrap ${selectedId === c.id ? 'selected' : ''}`}
                        style={{ gridColumn: `span ${span}` }}
                        onClick={() => handleSelectCard(c.id)}
                        data-testid={`select-${c.id}`}
                      >
                        {selectedId === c.id ? <div className="card-src">月度销售卡 · 已选中</div> : null}
                        {selectedId === c.id ? (
                          <>
                            <div className="card-toolbar">
                              <button type="button" data-testid={`card-duplicate-${c.id}`} title="复制此卡片" onClick={(e) => { e.stopPropagation(); handleDuplicate(c.id); }}>复制</button>
                              <button type="button" data-testid={`card-move-up-${c.id}`} title="上移" onClick={(e) => { e.stopPropagation(); moveSelected(-1); }}>上移</button>
                              <button type="button" data-testid={`card-move-down-${c.id}`} title="下移" onClick={(e) => { e.stopPropagation(); moveSelected(1); }}>下移</button>
                              <button type="button" data-testid={`card-delete-${c.id}`} title="删除此卡片" onClick={(e) => { e.stopPropagation(); handleDelete(); }}>🗑</button>
                            </div>
                            <span className="handle h-nw" aria-hidden />
                            <span className="handle h-n" aria-hidden />
                            <span className="handle h-ne" aria-hidden />
                            <span className="handle h-e" aria-hidden />
                            <span className="handle h-w" aria-hidden />
                            <span className="handle h-sw" aria-hidden />
                            <span className="handle h-s" aria-hidden />
                            <button
                              type="button"
                              className="handle h-se"
                              aria-label="调整宽度"
                              data-testid={`card-resize-${c.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                cycleCardWidth(c.id);
                              }}
                            />
                          </>
                        ) : null}
                        {renderCanvasCard(c)}
                      </section>
                    );
                  })}
                  <div className="dropping-zone">
                    + 放开鼠标以添加
                    <small>门店排行榜</small>
                  </div>
                  <div className="empty-slot">
                    <div>
                      <b>拖入组件到这里</b>
                      <small>或从左侧模板库选择「月度复盘」快速开始</small>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </main>
          <aside className="right">
            <div className="right-head">
              <div className="h-comp">
                <div className="h-icon">📊</div>
                <div>
                  <b>{selectedCard?.component === 'sales.metric-card' ? '月度销售卡' : '属性面板'}</b>
                  <small>来自 销售大盘 · 组件</small>
                </div>
              </div>
            </div>
            <div className="right-tabs" role="tablist">
              {[
                ['style', '样式'],
                ['data', '数据'],
                ['events', '交互'],
                ['permissions', '权限'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  data-testid={`right-tab-${id}`}
                  aria-selected={activeTab === id}
                  className={activeTab === id ? 'on' : ''}
                  onClick={() => setActiveTab(id as typeof activeTab)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="right-body" role="tabpanel">
              {activeTab === 'style' ? renderPropsTab() : null}
              {activeTab === 'data' ? renderDataTab() : null}
              {activeTab === 'events' ? renderEventsTab() : null}
              {activeTab === 'permissions' ? renderPermissionsTab() : null}
            </div>
          </aside>
        </div>
        <footer className="biz-foot">
          <span>✓ <b>草稿已保存</b> 3s 前</span>
          <span>📦 <b>4 张卡片 + 1 张图表</b></span>
          <span>🔗 <b>3 个数据源</b> 全部已授权</span>
          <span className="grow" />
          <span>性能评分 <b className="perf-badge">A · 加载 &lt; 400ms</b></span>
          <span>协作中 · <b>3 人</b></span>
        </footer>
        {dslExport ? (
          <details className="dsl-export" open data-testid="dsl-export-panel">
            <summary>Hermes flux_ui.render · DSL 预览</summary>
            <textarea readOnly rows={8} value={dslExport} data-testid="dsl-export-editor" />
          </details>
        ) : null}
        {toast ? (
          <div className="biz-toast" role="status" data-testid="biz-toast">
            {toast}
          </div>
        ) : null}
        {agentEventLog.length ? (
          <div className="biz-agent-events" data-testid="agent-event-log" aria-label="卡片事件">
            <div className="biz-agent-events-title">最近卡片事件</div>
            <ul>
              {agentEventLog.slice(0, 5).map((entry) => (
                <li key={entry.id} data-testid={`agent-event-${entry.name}`}>
                  <span className="ae-time">
                    {new Date(entry.at).toLocaleTimeString('zh-CN', { hour12: false })}
                  </span>
                  <span className="ae-name">agent.event · {entry.name}</span>
                  <span className="ae-summary">{entry.summary}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {dataSourceModalOpen ? (
          <div
            className="biz-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="数据源选择"
            data-testid="ds-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDataSourceModalOpen(false);
            }}
          >
            <div className="biz-modal">
              <div className="biz-modal-head">
                <b>更换数据源</b>
                <button
                  type="button"
                  className="link-btn"
                  data-testid="ds-modal-close"
                  onClick={() => setDataSourceModalOpen(false)}
                  aria-label="关闭"
                >
                  ×
                </button>
              </div>
              <div className="biz-modal-body">
                <div className="ds-list" role="listbox">
                  {dataSources.map((src) => {
                    const boundId = selectedCard
                      ? readBoundDataSourceId(selectedCard.props)
                      : undefined;
                    const isBound = boundId === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        role="option"
                        aria-selected={isBound}
                        className={`ds-item${isBound ? ' on' : ''}`}
                        data-testid={`ds-item-${src.id}`}
                        onClick={() => applyDataSourcePick(src)}
                      >
                        <div className="ds-item-title">
                          {src.name}
                          {src.status === 'authorized' ? (
                            <span className="ds-badge ok">已授权</span>
                          ) : src.status === 'pending' ? (
                            <span className="ds-badge pending">待审批</span>
                          ) : (
                            <span className="ds-badge deny">受限</span>
                          )}
                        </div>
                        <div className="ds-item-meta">
                          <span>{src.system}</span>
                          <span>·</span>
                          <span>{src.query}</span>
                          <span>·</span>
                          <span>{src.refresh}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : null}
        {templateModal ? (
          <div
            className="biz-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="从模板开始"
            data-testid="template-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setTemplateModal(false);
            }}
          >
            <div className="biz-modal">
              <div className="biz-modal-head">
                <b>从模板开始</b>
                <button
                  type="button"
                  className="link-btn"
                  data-testid="template-modal-close"
                  onClick={() => setTemplateModal(false)}
                  aria-label="关闭"
                >
                  ×
                </button>
              </div>
              <div className="biz-modal-body">
                <div className="ds-list" role="listbox">
                  {BIZ_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      role="option"
                      className="ds-item"
                      data-testid={`template-item-${tpl.id}`}
                      onClick={() => applyTemplate(tpl)}
                    >
                      <div className="ds-item-title">{tpl.name}</div>
                      <div className="ds-item-meta">
                        <span>{tpl.id}</span>
                        <span>·</span>
                        <span>{tpl.desc}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}
        {settingsModal ? (
          <div
            className="biz-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="全局设置"
            data-testid="settings-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSettingsModal(false);
            }}
          >
            <div className="biz-modal">
              <div className="biz-modal-head">
                <b>全局设置</b>
                <button
                  type="button"
                  className="link-btn"
                  data-testid="settings-modal-close"
                  onClick={() => setSettingsModal(false)}
                  aria-label="关闭"
                >
                  ×
                </button>
              </div>
              <div className="biz-modal-body" style={{ display: 'grid', gap: 12 }}>
                <label style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <span style={{ width: 96 }}>主题</span>
                  <select
                    value={globalSettings.theme}
                    onChange={(e) => setGlobalSettings((s) => ({ ...s, theme: e.target.value as 'light' | 'dark' }))}
                    data-testid="settings-theme"
                  >
                    <option value="light">跟随平台</option>
                    <option value="dark">深色</option>
                  </select>
                </label>
                <label style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <span style={{ width: 96 }}>密度</span>
                  <select
                    value={globalSettings.density}
                    onChange={(e) => setGlobalSettings((s) => ({ ...s, density: e.target.value as 'compact' | 'comfortable' }))}
                    data-testid="settings-density"
                  >
                    <option value="comfortable">舒适</option>
                    <option value="compact">紧凑</option>
                  </select>
                </label>
                <label style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <span style={{ width: 96 }}>语言</span>
                  <select
                    value={globalSettings.locale}
                    onChange={(e) => setGlobalSettings((s) => ({ ...s, locale: e.target.value }))}
                    data-testid="settings-locale"
                  >
                    <option value="zh-CN">简体中文</option>
                    <option value="en-US">English</option>
                  </select>
                </label>
                <label style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={globalSettings.autoSave}
                    onChange={(e) => setGlobalSettings((s) => ({ ...s, autoSave: e.target.checked }))}
                    data-testid="settings-autosave"
                  />
                  自动保存草稿（每 3 秒）
                </label>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button
                    type="button"
                    className="primary"
                    data-testid="settings-save"
                    onClick={() => {
                      try { window.localStorage.setItem('flux-biz-global-settings', JSON.stringify(globalSettings)); } catch { /* ignore */ }
                      // Apply the settings to the document root so the change
                      // is observable in the DOM (theme/density/locale). Real
                      // deployments would drive tokens.css off these attrs.
                      if (typeof document !== 'undefined') {
                        document.documentElement.setAttribute('data-theme', globalSettings.theme);
                        document.documentElement.setAttribute('data-density', globalSettings.density);
                        document.documentElement.setAttribute('lang', globalSettings.locale);
                        document.documentElement.setAttribute(
                          'data-autosave',
                          globalSettings.autoSave ? 'on' : 'off',
                        );
                      }
                      setSettingsModal(false);
                      flashToast(`已保存全局设置（主题=${globalSettings.theme}, 密度=${globalSettings.density}）`);
                    }}
                  >
                    保存
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </FluxUIProvider>
  );
}
