import { useCallback, useEffect, useState } from "react";
import { submissions } from "@hermes-flux/ui-mock";
import type { Submission } from "@hermes-flux/ui-mock";
import { DataTable, StatusBadge, APP_URLS } from "@hermes-flux/ui-prototype";
import type { StatusKind } from "@hermes-flux/ui-prototype";
import { AdminLayout } from "../layout/AdminLayout.js";
import "./v05.css";
import { NavWorkspace, type NavLocalSubmission } from "./DevCenterNav.js";

/**
 * Gateway HTTP base URL.
 *
 * Precedence (highest first):
 * 1. `?gateway=http://host:port` on the current URL — matches chat-demo's
 *    ad-hoc override and lets the operator swap gateways without editing
 *    env files. Accepts either `http://...` or `ws://...` (the latter is
 *    rewritten to `http` and stripped of a trailing `/flux` suffix so it
 *    can share a URL with the WebSocket clients).
 * 2. `VITE_GATEWAY_HTTP` build-time env var.
 * 3. `http://127.0.0.1:8787` (matches the default in `.env.example`).
 */
function resolveGatewayHttp(): string {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("gateway");
    if (q) {
      return q.replace(/^ws/, "http").replace(/\/flux(\?.*)?$/, "");
    }
  }
  return (
    (import.meta.env.VITE_GATEWAY_HTTP as string | undefined) ??
    "http://127.0.0.1:8787"
  );
}
const GATEWAY_HTTP = resolveGatewayHttp();

/**
 * Wire the 快速操作 grid (M-03) — each entry links to a concrete Studio /
 * CLI / observability surface rather than being decorative.
 */
const QUICK_ACTIONS: Array<{
  label: string;
  href: string;
  testId: string;
  hint: string;
  onClick?: () => void;
}> = [
  {
    label: "＋ 新建组件",
    href: APP_URLS.studio(),
    testId: "quick-new-component",
    hint: "打开 FluxUI Studio 从空白模板开始",
  },
  {
    label: "🧱 新建模板",
    href: APP_URLS.studioBiz(),
    testId: "quick-new-template",
    hint: "打开低代码 Studio 装配业务模板",
  },
  {
    label: "🔌 新建插件",
    href: `${APP_URLS.docs()}#plugins`,
    testId: "quick-new-plugin",
    hint: "阅读插件开发指南",
  },
  {
    label: "🧪 注册 Override",
    href: `${APP_URLS.docs()}#dev-override`,
    testId: "quick-register-override",
    hint: "了解 hermes-flux dev-override 命令",
  },
  {
    label: "📤 提交审核",
    href: "#local-submissions",
    testId: "quick-submit-review",
    hint: "定位到提交列表",
    onClick: () => {
      // Deep-scroll to the local submissions panel.
      requestAnimationFrame(() => {
        const el = document.querySelector('[data-testid="devcenter-local-submissions"]');
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    },
  },
  {
    label: "🚀 发起灰度",
    href: APP_URLS.observatory(),
    testId: "quick-launch-canary",
    hint: "转到 Observatory 观察灰度指标",
  },
];

type LocalSubmission = {
  source: "studio" | "studio-biz";
  submittedAt: string;
  nodes: number;
  layout?: string | undefined;
  title?: string | undefined;
  env?: 'canary' | 'production' | 'draft' | undefined;
  id?: string;
  state?: 'submitted' | 'reviewing' | 'approved' | 'rejected' | 'published';
  history?: Array<{ state: string; at: string; reason?: string }>;
  page: {
    version?: number;
    layout?: string;
    nodes?: Array<{ component?: string; versionRange?: string }>;
  };
};

function readLocalSubmissions(): LocalSubmission[] {
  if (typeof window === "undefined") return [];
  const out: LocalSubmission[] = [];
  try {
    const studio = window.localStorage.getItem("flux-studio-review");
    if (studio) {
      const parsed = JSON.parse(studio) as { submittedAt: string; page: LocalSubmission["page"] };
      const entry: LocalSubmission = {
        source: "studio",
        submittedAt: parsed.submittedAt,
        nodes: parsed.page?.nodes?.length ?? 0,
        page: parsed.page,
      };
      if (parsed.page?.layout !== undefined) entry.layout = parsed.page.layout;
      out.push(entry);
    }
  } catch {
    /* ignore malformed */
  }
  try {
    const biz = window.localStorage.getItem("flux-biz-publish");
    if (biz) {
      const parsed = JSON.parse(biz) as {
        publishedAt?: string;
        title?: string;
        env?: 'canary' | 'production' | 'draft';
        page: LocalSubmission["page"];
      };
      const entry: LocalSubmission = {
        source: "studio-biz",
        submittedAt: parsed.publishedAt ?? new Date().toISOString(),
        nodes: parsed.page?.nodes?.length ?? 0,
        page: parsed.page,
      };
      if (parsed.page?.layout !== undefined) entry.layout = parsed.page.layout;
      if (parsed.title !== undefined) entry.title = parsed.title;
      if (parsed.env !== undefined) entry.env = parsed.env;
      out.push(entry);
    }
  } catch {
    /* ignore malformed */
  }
  return out;
}

const KPI_ITEMS = [
  { label: "30 日调用量", value: "418.6K", trend: "↑ 32.4%", highlight: true, color: "#fff", points: "0,24 12,20 24,22 36,14 48,16 60,8 70,6" },
  { label: "已发布组件", value: "14", trend: "+ 2", color: "#E1251B", points: "0,22 12,20 24,18 36,20 48,14 60,10 70,12" },
  { label: "审核中", value: "3", trend: "待处理", color: "#F5A623", points: "0,18 12,20 24,14 36,16 48,10 60,14 70,8" },
  { label: "错误率 (P95)", value: "0.14%", trend: "↓ 0.06pp", color: "#22A06B", points: "0,10 12,14 24,12 36,18 48,14 60,20 70,22" },
];

const COMPONENT_ROWS = [
  { name: "Metric Card", id: "sales.metric-card", icon: "📊", version: "1.0.3", status: "published", calls: "128,412", errorRate: "0.08%", score: "★ 4.9" },
  { name: "Trend Chart", id: "chart.trend-line", icon: "📈", version: "2.1.0", status: "published", calls: "96,224", errorRate: "0.12%", score: "★ 4.8" },
  { name: "Tracking Card", id: "logi.tracking-card", icon: "🚚", version: "1.1.0", status: "canary", calls: "48,102", errorRate: "0.34%", score: "★ 4.5" },
  { name: "Recon Card", id: "fin.recon-card", icon: "🧾", version: "0.9.1", status: "reviewing", calls: "—", errorRate: "—", score: "—" },
  { name: "Customer Card", id: "crm.customer-card", icon: "👤", version: "1.0.0", status: "disabled", calls: "2,104", errorRate: "2.4%", score: "★ 3.2" },
];

type ComponentRow = (typeof COMPONENT_ROWS)[number];

/** Parse "128,412" / "0.08%" / "★ 4.9" / "—" into a sortable number. */
function numeric(text: string): number {
  const m = text.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : -1;
}

const TIMELINE = [
  {
    mark: "✓",
    body: (
      <>
        <b>sales.metric-card@1.0.3</b> 审核通过，已进入 <b>Published</b> 状态。
      </>
    ),
    time: "3 分钟前 · 审核员 王芳",
  },
  {
    mark: "!",
    markStyle: { background: "#FFF3DF", color: "var(--warn)" },
    body: (
      <>
        <b>logi.tracking-card@1.1.0</b> 灰度阶段错误率上升至 0.34%，触发监控告警。
      </>
    ),
    time: "2 小时前 · 阈值 0.30%",
  },
  {
    mark: "📥",
    body: (
      <>
        <b>fin.recon-card@0.9.1</b> 已提交审核，预计 <b>4 小时</b>内处理。
      </>
    ),
    time: "今天 08:12 · Studio CLI 提交",
  },
];

function submissionStatusKind(status: Submission["status"]): StatusKind {
  switch (status) {
    case "reviewing":
    case "submitted":
    case "draft":
      return "reviewing";
    case "approved":
      return "passed";
    case "published":
      return "published";
    case "rejected":
      return "fail";
  }
}

function submissionStatusLabel(status: Submission["status"]): string {
  switch (status) {
    case "reviewing":
      return "审核中";
    case "submitted":
      return "已提交";
    case "draft":
      return "草稿";
    case "approved":
      return "已通过";
    case "published":
      return "已发布";
    case "rejected":
      return "已驳回";
  }
}

function componentStatusKind(status: string): StatusKind {
  if (status === "published") return "published";
  if (status === "reviewing") return "reviewing";
  if (status === "disabled") return "fail";
  return "reviewing";
}

function componentStatusLabel(status: string): string {
  if (status === "published") return "已发布";
  if (status === "reviewing") return "审核中";
  if (status === "canary") return "灰度中 20%";
  if (status === "disabled") return "已停用";
  return "草稿";
}

function DevKpis() {
  return _DevKpis();
}
function _DevKpis() {
  return (
    <div className="v05-kpi-row">
      {KPI_ITEMS.map((item) => (
        <div key={item.label} className={`v05-kpi${item.highlight ? " hi" : ""}`}>
          <div className="lbl">{item.label}</div>
          <div className="val">
            {item.value}
            <span className="trend">{item.trend}</span>
          </div>
          <svg className="v05-spark" width="70" height="30" viewBox="0 0 70 30" aria-hidden="true">
            <polyline fill="none" stroke={item.color} strokeWidth="1.5" points={item.points} />
          </svg>
        </div>
      ))}
    </div>
  );
}

/**
 * Advance a Studio/-biz submission through the Review Publish state machine
 * (S-15) via `POST /publish/:id/transition`. Falls back to a passive badge
 * for entries that do not yet come from the gateway (client-only, no id).
 */
function SubmissionStateControls(props: {
  submission: LocalSubmission;
  onChange: () => void;
}): JSX.Element {
  const { submission, onChange } = props;
  const [pending, setPending] = useState<string | null>(null);
  const state = submission.state ?? (submission.source === 'studio' ? 'submitted' : 'published');
  const NEXT: Record<NonNullable<LocalSubmission['state']>, Array<NonNullable<LocalSubmission['state']>>> = {
    submitted: ['reviewing', 'rejected'],
    reviewing: ['approved', 'rejected'],
    approved: ['published', 'rejected'],
    rejected: ['reviewing'],
    published: [],
  };
  const nextOptions = submission.id ? NEXT[state] : [];
  const kindFor = (s: NonNullable<LocalSubmission['state']>): StatusKind => {
    if (s === 'published' || s === 'approved') return 'passed';
    if (s === 'rejected') return 'fail';
    return 'reviewing';
  };
  const labelFor = (s: NonNullable<LocalSubmission['state']>): string =>
    ({ submitted: '待审核', reviewing: '审核中', approved: '已通过', rejected: '已驳回', published: '已发布' })[s];
  const doTransition = async (next: NonNullable<LocalSubmission['state']>): Promise<void> => {
    if (!submission.id) return;
    setPending(next);
    try {
      await fetch(`${GATEWAY_HTTP}/publish/${encodeURIComponent(submission.id)}/transition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: next }),
      });
      onChange();
    } catch {
      /* offline */
    } finally {
      setPending(null);
    }
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <StatusBadge kind={kindFor(state)} label={labelFor(state)} />
      {nextOptions.map((next) => (
        <button
          key={next}
          type="button"
          className="btn btn-ghost"
          data-testid={`submission-transition-${submission.id}-${next}`}
          disabled={pending === next}
          onClick={() => void doTransition(next)}
          style={{ padding: '4px 10px', fontSize: 12 }}
        >
          → {labelFor(next)}
        </button>
      ))}
    </div>
  );
}

type UsageRange = '24h' | '7d' | '30d';
type UsageKind = 'render' | 'publish' | 'override' | 'conversation' | 'agent-event';
const USAGE_KIND_LABELS: Record<UsageKind, string> = {
  render: '渲染',
  publish: '发布',
  override: 'Override',
  conversation: '会话',
  'agent-event': 'Agent 事件',
};
interface UsageBucket {
  label: string;
  startedAt: number;
  total: number;
  counts: Record<UsageKind, number>;
}
interface UsageSnapshot {
  range: UsageRange;
  buckets: UsageBucket[];
  total: number;
}

const RANGE_LABELS: Array<[UsageRange, string]> = [
  ['30d', '30 天'],
  ['7d', '7 天'],
  ['24h', '24 小时'],
];

function shortLabel(range: UsageRange, label: string): string {
  // "2026-07-18T20" -> "20:00"    for 24h buckets
  // "2026-07-18"    -> "07-18"    for day buckets
  if (range === '24h') {
    const hour = label.slice(-2);
    return `${hour}:00`;
  }
  return label.slice(5);
}

function UsageTrendPanel() {
  const [range, setRange] = useState<UsageRange>('30d');
  const [snapshot, setSnapshot] = useState<UsageSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  // ADM-35 · which data point the pointer / keyboard focus is on, so the
  // chart can surface an exact per-bucket tooltip instead of being a
  // look-but-can't-touch line.
  const [activePoint, setActivePoint] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const res = await fetch(`${GATEWAY_HTTP}/usage/trend?range=${range}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as UsageSnapshot;
        if (!cancelled) {
          setSnapshot(data);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message || 'gateway offline');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [range, reloadKey]);

  const buckets = snapshot?.buckets ?? [];
  const maxTotal = buckets.reduce((m, b) => Math.max(m, b.total), 0) || 1;

  // Drop any stale hover selection when the range (and therefore the bucket
  // set) changes, so the tooltip never points at a non-existent index.
  useEffect(() => {
    setActivePoint(null);
  }, [range, reloadKey]);

  // Build a smoothed polyline over the buckets. Chart area 40..680 x 20..180.
  const CHART_LEFT = 40;
  const CHART_RIGHT = 680;
  const CHART_TOP = 20;
  const CHART_BOTTOM = 180;
  const width = CHART_RIGHT - CHART_LEFT;
  const height = CHART_BOTTOM - CHART_TOP;
  const pointFor = (bucket: UsageBucket, i: number): [number, number] => {
    const x = buckets.length <= 1 ? CHART_LEFT : CHART_LEFT + (i / (buckets.length - 1)) * width;
    const y = CHART_BOTTOM - (bucket.total / maxTotal) * height;
    return [x, y];
  };
  const linePath = buckets
    .map((b, i) => {
      const [x, y] = pointFor(b, i);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPath = buckets.length
    ? `${linePath} L${CHART_RIGHT},${CHART_BOTTOM} L${CHART_LEFT},${CHART_BOTTOM} Z`
    : '';
  const xTicks: Array<{ x: number; label: string }> = [];
  if (buckets.length) {
    const stops = Math.min(5, buckets.length);
    for (let i = 0; i < stops; i++) {
      const idx = Math.round((i / (stops - 1)) * (buckets.length - 1));
      const b = buckets[idx];
      if (b) {
        const [x] = pointFor(b, idx);
        xTicks.push({ x, label: shortLabel(range, b.label) });
      }
    }
  }
  const yTicks = [0.25, 0.5, 0.75, 1].map((frac) => ({
    y: CHART_BOTTOM - frac * height,
    label: Math.round(maxTotal * frac).toLocaleString(),
  }));

  const totalCalls = snapshot?.total ?? 0;
  return (
    <div className="v05-panel" data-testid="devcenter-usage-trend">
      <div className="v05-panel-head">
        <h3>📈 组件调用趋势</h3>
        <div className="v05-filter-row" data-testid="usage-trend-filters">
          {RANGE_LABELS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`v05-pill${range === key ? ' on' : ''}`}
              onClick={() => setRange(key)}
              data-testid={`usage-range-${key}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="v05-panel-body">
        {!loading && buckets.length === 0 ? (
          <div className="v05-chart-empty" data-testid="usage-trend-empty">
            <p className="v05-chart-empty-title">
              {error ? '无法连接调用趋势服务' : '暂无调用数据'}
            </p>
            <p className="v05-chart-empty-sub">
              {error
                ? `网关未响应（${error}）· 确认 agent-gateway 已启动并提供 HTTP 端点`
                : '产生一些渲染 / 发布 / 会话事件后，这里会显示趋势'}
            </p>
            <button
              type="button"
              className="v05-pill"
              data-testid="usage-trend-retry"
              onClick={() => {
                setLoading(true);
                setReloadKey((k) => k + 1);
              }}
            >
              重试
            </button>
          </div>
        ) : null}
        <svg className="v05-line-chart" viewBox="0 0 700 220" width="100%" aria-label="组件调用趋势" data-testid="usage-trend-svg">
          <g stroke="#EEE" strokeWidth="1">
            {yTicks.map((t) => (
              <line key={t.y} x1={CHART_LEFT} y1={t.y} x2={CHART_RIGHT} y2={t.y} />
            ))}
          </g>
          <g fontSize="10" fill="#999">
            {yTicks.map((t) => (
              <text key={t.y} x="0" y={t.y + 4}>{t.label}</text>
            ))}
          </g>
          {areaPath ? <path d={areaPath} fill="rgba(225,37,27,0.10)" /> : null}
          {linePath ? (
            <path d={linePath} fill="none" stroke="#E1251B" strokeWidth="2.4" />
          ) : null}
          <g fontSize="10" fill="#666">
            {xTicks.map((t) => (
              <text key={t.x} x={t.x - 12} y="205">{t.label}</text>
            ))}
          </g>
          {/* ADM-35 · interactive data points. Each bucket gets a hover /
              focus target so the chart reports exact numbers per day. */}
          <g data-testid="usage-trend-points">
            {buckets.map((b, i) => {
              const [x, y] = pointFor(b, i);
              const isActive = activePoint === i;
              return (
                <g key={b.startedAt}>
                  {isActive ? (
                    <line x1={x} y1={CHART_TOP} x2={x} y2={CHART_BOTTOM} stroke="#E1251B" strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />
                  ) : null}
                  <circle
                    cx={x}
                    cy={y}
                    r={isActive ? 4.5 : 3}
                    fill={isActive ? '#E1251B' : '#fff'}
                    stroke="#E1251B"
                    strokeWidth="1.6"
                  />
                  {/* Larger transparent hit area for easy hover / tap. */}
                  <circle
                    cx={x}
                    cy={y}
                    r={12}
                    fill="transparent"
                    tabIndex={0}
                    role="button"
                    aria-label={`${b.label} · ${b.total.toLocaleString()} 次调用`}
                    data-testid={`usage-trend-point-${i}`}
                    style={{ cursor: 'pointer', outline: 'none' }}
                    onMouseEnter={() => setActivePoint(i)}
                    onMouseLeave={() => setActivePoint((prev) => (prev === i ? null : prev))}
                    onFocus={() => setActivePoint(i)}
                    onBlur={() => setActivePoint((prev) => (prev === i ? null : prev))}
                    onClick={() => setActivePoint((prev) => (prev === i ? null : i))}
                  />
                </g>
              );
            })}
          </g>
          {activePoint !== null && buckets[activePoint] ? (() => {
            const b = buckets[activePoint]!;
            const [px, py] = pointFor(b, activePoint);
            const rows = (Object.keys(USAGE_KIND_LABELS) as UsageKind[])
              .map((k) => ({ k, v: b.counts?.[k] ?? 0 }))
              .filter((r) => r.v > 0);
            const boxW = 150;
            const boxH = 34 + rows.length * 14;
            const bx = Math.min(Math.max(px - boxW / 2, CHART_LEFT), CHART_RIGHT - boxW);
            const by = Math.max(py - boxH - 12, CHART_TOP);
            return (
              <g data-testid="usage-trend-tooltip" pointerEvents="none">
                <rect x={bx} y={by} width={boxW} height={boxH} rx="6" fill="#1F1F1F" opacity="0.94" />
                <text x={bx + 10} y={by + 16} fontSize="11" fill="#fff" fontWeight="600">{b.label}</text>
                <text x={bx + 10} y={by + 30} fontSize="11" fill="#FFB4AE" data-testid="usage-trend-tooltip-total">{b.total.toLocaleString()} 次调用</text>
                {rows.map((r, ri) => (
                  <text key={r.k} x={bx + 10} y={by + 44 + ri * 14} fontSize="10" fill="#CFCFCF">
                    {USAGE_KIND_LABELS[r.k]} · {r.v.toLocaleString()}
                  </text>
                ))}
              </g>
            );
          })() : null}
        </svg>
        <div className="v05-chart-legend">
          <span data-testid="usage-trend-total"><i className="solid" /> {range === '24h' ? '过去 24 小时' : range === '7d' ? '过去 7 天' : '过去 30 天'} · {totalCalls.toLocaleString()} 次调用</span>
          {error ? (
            <span data-testid="usage-trend-error" className="mono" style={{ color: '#B8382E' }}>· gateway offline ({error})</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function DevCenter() {
  const [activeNav, setActiveNav] = useState("overview");
  const [localSubs, setLocalSubs] = useState<LocalSubmission[]>(() => readLocalSubmissions());
  // ADM-05 · Toast for quick-action clicks so external-tab navigations
  //   (which otherwise leave the current page unchanged) still surface
  //   visible feedback and offer a fallback when the popup is blocked.
  const [toast, setToast] = useState<string | null>(null);
  // ADM-09 · component table row drilldown drawer.
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  // ADM-10 · expand a local submission to review its actual card payload
  //   (component list) before approving/rejecting it.
  const [expandedSubKey, setExpandedSubKey] = useState<string | null>(null);
  const flashToast = useCallback((msg: string): void => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2400);
  }, []);
  const openExternal = useCallback((label: string, url: string): void => {
    if (typeof window === "undefined") return;
    // window.open(..., 'noopener') always returns null per the WHATWG
    // spec, so we can't detect popup-blocker rejections that way. Fire
    // the open + always copy the URL to the clipboard as a safety net
    // + surface a single toast describing both effects. If the popup
    // is blocked, the user can paste the copied URL.
    window.open(url, "_blank", "noopener");
    void navigator.clipboard?.writeText(url).catch(() => {});
    flashToast(`已在新标签打开 · ${label}（已复制链接：${url}）`);
  }, [flashToast]);
  const refreshSubs = useCallback(async (): Promise<void> => {
    const local = readLocalSubmissions();
    let gateway: LocalSubmission[] = [];
    try {
      const res = await fetch(`${GATEWAY_HTTP}/publish/list`);
      if (res.ok) {
        const data = (await res.json()) as { items: Array<{
          id?: string;
          state?: LocalSubmission['state'];
          history?: LocalSubmission['history'];
          source: 'studio' | 'studio-biz';
          submittedAt: string;
          title?: string;
          env?: 'canary' | 'production' | 'draft';
          nodes: number;
          layout?: string;
          page: LocalSubmission['page'];
        }> };
        gateway = data.items.map((x) => {
          const entry: LocalSubmission = {
            source: x.source,
            submittedAt: x.submittedAt,
            nodes: x.nodes,
            page: x.page,
          };
          if (x.layout !== undefined) entry.layout = x.layout;
          if (x.title !== undefined) entry.title = x.title;
          if (x.id !== undefined) entry.id = x.id;
          if (x.state !== undefined) entry.state = x.state;
          if (x.history !== undefined) entry.history = x.history;
          if (x.env !== undefined) entry.env = x.env;
          return entry;
        });
      }
    } catch {
      /* offline */
    }
    // Combine: gateway first (multi-origin bridge), then local (same-origin only).
    // De-dup by submittedAt + source.
    const seen = new Set<string>();
    const merged: LocalSubmission[] = [];
    for (const s of [...gateway, ...local]) {
      const key = `${s.source}|${s.submittedAt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(s);
    }
    setLocalSubs(merged);
  }, []);
  useEffect(() => {
    void refreshSubs();
    const iv = window.setInterval(() => void refreshSubs(), 4000);
    const onFocus = (): void => void refreshSubs();
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onFocus);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onFocus);
    };
  }, [refreshSubs]);

  if (activeNav === "submissions") {
    return (
      <AdminLayout activeId={activeNav} onSelect={setActiveNav}>
        <div className="v05-page-head">
          <div>
            <h1>
              提交与审核
              <span className="v05-readonly-tag">只读 · 非 v06 审核台</span>
            </h1>
            <p>
              展示 CLI <code>hermes card submit</code> / <code>status</code> 返回的 submission
              状态与自动检查摘要。
            </p>
          </div>
        </div>

        <div className="v05-panel">
          <div className="v05-panel-head">
            <h3>📤 提交列表（{submissions.length}）</h3>
          </div>
          <div className="v05-panel-body">
            <DataTable
              rows={submissions}
              rowKey={(row) => row.id}
              columns={[
                {
                  key: "component",
                  header: "组件",
                  render: (row) => (
                    <div>
                      <b>{row.componentId}</b>
                      <div className="v05-comp-id">@{row.version}</div>
                    </div>
                  ),
                },
                {
                  key: "status",
                  header: "状态",
                  render: (row) => (
                    <StatusBadge
                      kind={submissionStatusKind(row.status)}
                      label={submissionStatusLabel(row.status)}
                    />
                  ),
                },
                {
                  key: "submittedAt",
                  header: "提交时间",
                  render: (row) => new Date(row.submittedAt).toLocaleString("zh-CN"),
                },
                {
                  key: "checks",
                  header: "检查项",
                  render: (row) => {
                    const pass = row.checks.filter((c) => c.status === "pass").length;
                    const warn = row.checks.filter((c) => c.status === "warn").length;
                    const fail = row.checks.filter((c) => c.status === "fail").length;
                    return (
                      <span>
                        {pass} pass · {warn} warn · {fail} fail
                      </span>
                    );
                  },
                },
              ]}
            />

            {submissions.map((sub) => (
              <div key={sub.id} className="v05-review-detail">
                <h4>
                  检查摘要 · {sub.componentId}@{sub.version}
                </h4>
                {sub.checks.map((check) => (
                  <div key={check.id} className="v05-check-row">
                    <div>
                      <div>{check.label}</div>
                      {check.detail ? (
                        <div className="v05-check-detail">{check.detail}</div>
                      ) : null}
                    </div>
                    <StatusBadge
                      kind={
                        check.status === "pass"
                          ? "passed"
                          : check.status === "warn"
                            ? "reviewing"
                            : "fail"
                      }
                      label={check.status === "pass" ? "通过" : check.status === "warn" ? "警告" : "失败"}
                    />
                  </div>
                ))}
                {sub.rejectReason ? (
                  <div className="v05-reject-reason">驳回原因：{sub.rejectReason}</div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </AdminLayout>
    );
  }

  // ---- Additional nav views (M-*): keep the sidenav useful instead of
  // being decorative highlights. Each view renders a focused workspace
  // panel using the same v05 layout tokens.
  if (activeNav !== "overview") {
    return (
      <AdminLayout activeId={activeNav} onSelect={setActiveNav}>
        <NavWorkspace
          activeId={activeNav}
          localSubs={localSubs as unknown as NavLocalSubmission[]}
          onSelectSubmissions={() => setActiveNav("submissions")}
        />
      </AdminLayout>
    );
  }

  return (
      <AdminLayout activeId={activeNav} onSelect={setActiveNav}>
      <div className="v05-page-head">
        <div>
          <h1>👋 早上好，张伟</h1>
          <p>
            你的组件本周共产生 <b>96.4K</b> 次调用，同比上升{" "}
            <b style={{ color: "var(--jd-red)" }}>↑ 32.4%</b>。有 <b>3</b>{" "}
            个组件正在审核中。
          </p>
        </div>
        <div className="actions">
          <a
            className="btn btn-ghost"
            href={APP_URLS.docs()}
            target="_blank"
            rel="noopener noreferrer"
          >
            📖 阅读文档
          </a>
          <a
            className="btn btn-primary"
            href={APP_URLS.studio()}
            target="_blank"
            rel="noopener noreferrer"
          >
            ＋ 新建组件
          </a>
        </div>
      </div>

      <div className="v05-kpi-wrap">
        <DevKpis />
      </div>

      <div className="v05-two-col" style={{ marginTop: 0 }}>
        <UsageTrendPanel />

        <div className="v05-panel">
          <div className="v05-panel-head">
            <h3>⚡ 快速操作</h3>
          </div>
          <div className="v05-panel-body">
            <div className="v05-quick">
              {QUICK_ACTIONS.map((action) => (
                <a
                  key={action.label}
                  className="v05-quick-item"
                  data-testid={action.testId}
                  href={action.href}
                  target={action.href.startsWith('http') ? '_blank' : undefined}
                  rel={action.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                  onClick={(e) => {
                    if (action.onClick) {
                      action.onClick();
                      return;
                    }
                    if (action.href.startsWith('http')) {
                      // Intercept external nav so we can surface a toast +
                      // fall back to clipboard when the browser blocks
                      // the popup.
                      e.preventDefault();
                      openExternal(action.label, action.href);
                    }
                    // Same-page anchors (#local-submissions) fall through
                    // to the browser's default hash-scroll.
                  }}
                  role="button"
                  tabIndex={0}
                  title={action.hint}
                >
                  {action.label}
                </a>
              ))}
            </div>
            <div style={{ borderTop: "1px solid var(--line)", marginTop: 16, paddingTop: 16 }}>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--ink-4)",
                  letterSpacing: 1,
                  textTransform: "uppercase",
                  marginBottom: 8,
                }}
              >
                配额使用
              </div>
              <div className="v05-usage-row">
                <span className="name">组件调用 / 月</span>
                <span className="bar">
                  <span style={{ width: "64%" }} />
                </span>
                <span className="val">64%</span>
              </div>
              <div className="v05-usage-row">
                <span className="name">Dev Override 数量</span>
                <span className="bar">
                  <span style={{ width: "42%" }} />
                </span>
                <span className="val">42%</span>
              </div>
              <div className="v05-usage-row">
                <span className="name">CDN 流量 (GB)</span>
                <span className="bar">
                  <span className="warn" style={{ width: "78%" }} />
                </span>
                <span className="val">78%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="v05-two-col">
        <div className="v05-panel" data-testid="devcenter-components">
          <div className="v05-panel-head">
            <h3>🧩 我的组件（14）</h3>
            <a
              className="btn btn-ghost"
              style={{ padding: "4px 12px", fontSize: 12 }}
              href={APP_URLS.studio()}
              target="_blank"
              rel="noopener noreferrer"
            >
              查看全部 →
            </a>
          </div>
          <div>
            <DataTable
              rows={COMPONENT_ROWS}
              rowKey={(row) => row.id}
              onRowClick={(row) =>
                setSelectedComponentId((prev) => (prev === row.id ? null : row.id))
              }
              isRowActive={(row) => row.id === selectedComponentId}
              rowTestId={(row) => `comp-row-${row.id}`}
              columns={[
                {
                  key: "name",
                  header: "组件",
                  render: (row) => (
                    <div className="v05-comp-cell">
                      <div className="v05-comp-thumb">{row.icon}</div>
                      <div>
                        <b>{row.name}</b>
                        <div className="v05-comp-id">{row.id}</div>
                      </div>
                    </div>
                  ),
                  sortValue: (row) => row.name,
                },
                {
                  key: "version",
                  header: "版本",
                  render: (row) => row.version,
                },
                {
                  key: "status",
                  header: "状态",
                  render: (row) => (
                    <StatusBadge
                      kind={componentStatusKind(row.status)}
                      label={componentStatusLabel(row.status)}
                    />
                  ),
                  sortValue: (row) => row.status,
                },
                {
                  key: "calls",
                  header: "30 日调用",
                  render: (row) => <b>{row.calls}</b>,
                  sortValue: (row) => numeric(row.calls),
                },
                {
                  key: "errorRate",
                  header: "错误率",
                  render: (row) => (
                    <span className={row.status === "disabled" ? "v05-err" : "v05-ok"}>{row.errorRate}</span>
                  ),
                  sortValue: (row) => numeric(row.errorRate),
                },
                {
                  key: "score",
                  header: "评分",
                  render: (row) => row.score,
                  sortValue: (row) => numeric(row.score),
                },
              ]}
            />
          </div>
          {selectedComponentId
            ? (() => {
                const row = COMPONENT_ROWS.find((r) => r.id === selectedComponentId);
                if (!row) return null;
                return (
                  <div className="v05-comp-detail" data-testid="comp-row-detail">
                    <div className="v05-comp-detail-head">
                      <div className="v05-comp-cell">
                        <div className="v05-comp-thumb">{row.icon}</div>
                        <div>
                          <b>{row.name}</b>
                          <div className="v05-comp-id">{row.id}@{row.version}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        data-testid="comp-row-detail-close"
                        onClick={() => setSelectedComponentId(null)}
                        aria-label="关闭组件详情"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="v05-comp-detail-grid">
                      <div><span>状态</span><StatusBadge kind={componentStatusKind(row.status)} label={componentStatusLabel(row.status)} /></div>
                      <div><span>30 日调用</span><b data-testid="comp-row-detail-calls">{row.calls}</b></div>
                      <div><span>错误率</span><b>{row.errorRate}</b></div>
                      <div><span>评分</span><b>{row.score}</b></div>
                    </div>
                    <div className="v05-comp-detail-actions">
                      <a
                        className="btn btn-ghost"
                        href={APP_URLS.studio()}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="comp-row-detail-open"
                      >
                        在 Studio 打开 →
                      </a>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        data-testid="comp-row-detail-copy"
                        onClick={() => {
                          const ref = `${row.id}@${row.version}`;
                          void navigator.clipboard?.writeText(ref).catch(() => {});
                          flashToast(`已复制组件引用 · ${ref}`);
                        }}
                      >
                        复制引用
                      </button>
                    </div>
                  </div>
                );
              })()
            : null}
        </div>

        <div className="v05-panel">
          <div className="v05-panel-head">
            <h3>🔔 最近动态</h3>
          </div>
          <div className="v05-panel-body">
            {TIMELINE.map((item) => (
              <div key={item.time} className="v05-timeline-item">
                <div className="v05-tl-mark" style={item.markStyle}>
                  {item.mark}
                </div>
                <div className="v05-tl-body">
                  {item.body}
                  <div className="v05-tl-time">{item.time}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="v05-panel"
        id="local-submissions"
        data-testid="devcenter-local-submissions"
        style={{ marginTop: 16 }}
      >
        <div className="v05-panel-head">
          <h3>📥 来自 Studio 的提交（{localSubs.length}）</h3>
          <span style={{ fontSize: 12, color: "var(--ink-4)" }}>
            从浏览器 localStorage 读取 · studio/-biz 提交/发布实时同步
          </span>
        </div>
        <div className="v05-panel-body">
          {localSubs.length === 0 ? (
            <div
              data-testid="devcenter-local-empty"
              style={{ padding: "12px 0", color: "var(--ink-4)", fontSize: 13 }}
            >
              还没有 Studio 提交。在 Studio 画布点击「提交审核」或 Studio-biz 点击「发布」后返回本页即可看到。
            </div>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              {localSubs.map((sub, i) => {
                const subKey = `${sub.source}-${i}`;
                const isExpanded = expandedSubKey === subKey;
                const cards = sub.page?.nodes ?? [];
                return (
                  <li
                    key={subKey}
                    data-testid={`local-sub-${sub.source}`}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      padding: "10px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {sub.source === "studio" ? "🎨 Studio · 提交审核" : "🧩 Studio-biz · 发布"}
                          {sub.title ? ` · ${sub.title}` : ""}
                          {sub.env ? (
                            <span
                              data-testid={`sub-env-${subKey}`}
                              style={{
                                marginLeft: 8,
                                fontSize: 11,
                                padding: "1px 8px",
                                borderRadius: 10,
                                fontWeight: 600,
                                color:
                                  sub.env === "production"
                                    ? "#1F8F4E"
                                    : sub.env === "canary"
                                      ? "#B8700F"
                                      : "var(--ink-4)",
                                background:
                                  sub.env === "production"
                                    ? "rgba(31,143,78,0.12)"
                                    : sub.env === "canary"
                                      ? "rgba(184,112,15,0.12)"
                                      : "rgba(140,140,140,0.14)",
                              }}
                            >
                              {sub.env === "production" ? "正式" : sub.env === "canary" ? "灰度" : "草稿"}
                            </span>
                          ) : null}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--ink-4)", marginTop: 2 }}>
                          {sub.nodes} 张卡片 · layout={sub.layout ?? "?"} · {new Date(sub.submittedAt).toLocaleString("zh-CN")}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          data-testid={`sub-inspect-${subKey}`}
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedSubKey(isExpanded ? null : subKey)}
                        >
                          {isExpanded ? "收起内容" : "查看内容"}
                        </button>
                        <SubmissionStateControls
                          submission={sub}
                          onChange={() => void refreshSubs()}
                        />
                      </div>
                    </div>
                    {isExpanded ? (
                      <div
                        data-testid={`sub-detail-${subKey}`}
                        style={{
                          borderTop: "1px dashed var(--line)",
                          paddingTop: 8,
                          fontSize: 12,
                          color: "var(--ink-3)",
                        }}
                      >
                        <div style={{ marginBottom: 6, color: "var(--ink-4)" }}>
                          Page DSL · version={sub.page?.version ?? "?"} · layout={sub.page?.layout ?? sub.layout ?? "?"}
                        </div>
                        {cards.length === 0 ? (
                          <div data-testid={`sub-detail-empty-${subKey}`} style={{ color: "var(--ink-4)" }}>
                            该提交不含任何卡片节点。
                          </div>
                        ) : (
                          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 3 }}>
                            {cards.map((node, ni) => (
                              <li key={ni} style={{ fontFamily: "var(--mono, monospace)" }}>
                                {node.component ?? "(未命名组件)"}
                                {node.versionRange ? ` @ ${node.versionRange}` : ""}
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      {toast ? (
        <div
          className="devcenter-toast"
          role="status"
          data-testid="devcenter-toast"
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--ink-1, #1b1b1f)',
            color: 'var(--ink-inv, #fff)',
            padding: '10px 16px',
            borderRadius: 6,
            fontSize: 13,
            zIndex: 40,
            boxShadow: '0 8px 24px rgba(0,0,0,.18)',
          }}
        >
          {toast}
        </div>
      ) : null}
    </AdminLayout>
  );
}
