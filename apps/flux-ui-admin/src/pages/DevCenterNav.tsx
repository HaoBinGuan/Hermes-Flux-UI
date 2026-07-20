import { useState } from "react";
import { DataTable, StatusBadge, APP_URLS } from "@hermes-flux/ui-prototype";
import type { StatusKind } from "@hermes-flux/ui-prototype";

export type NavLocalSubmission = {
  source: "studio" | "studio-biz";
  submittedAt: string;
  nodes: number;
  layout?: string | undefined;
  title?: string | undefined;
};

export type NavWorkspaceProps = {
  activeId: string;
  localSubs: NavLocalSubmission[];
  onSelectSubmissions: () => void;
};

const COMPONENT_ROWS = [
  { name: "Metric Card", id: "sales.metric-card", icon: "M", version: "1.0.3", status: "published", calls: "128,412", errorRate: "0.08%", score: "4.9" },
  { name: "Trend Chart", id: "sales.trend-chart", icon: "T", version: "2.1.0", status: "published", calls: "96,224", errorRate: "0.12%", score: "4.8" },
  { name: "Order List", id: "sales.order-list", icon: "O", version: "1.1.5", status: "published", calls: "48,102", errorRate: "0.34%", score: "4.5" },
  { name: "Recon Card", id: "fin.recon-card", icon: "R", version: "0.9.1", status: "reviewing", calls: "-", errorRate: "-", score: "-" },
  { name: "Customer Card", id: "crm.customer-card", icon: "C", version: "1.0.0", status: "disabled", calls: "2,104", errorRate: "2.4%", score: "3.2" },
];

const TEMPLATE_ROWS = [
  { id: "tpl.monthly-review", name: "Monthly Review", icon: "M", desc: "3 metric-card + trend-chart + order-list template." },
  { id: "tpl.canary-dashboard", name: "Canary Dashboard", icon: "C", desc: "error-rate + p95 + version split." },
  { id: "tpl.expense-approval", name: "Expense Approval", icon: "E", desc: "expense request with approval flow." },
  { id: "tpl.weather-daily", name: "Weather Daily", icon: "W", desc: "location + temperature + advisory." },
];

const PLUGIN_ROWS = [
  { id: "sales-insight-plugin", name: "Sales Insight Plugin", icon: "S", desc: "Cards+Tools+Templates composite.", permissions: ["read:sales", "read:orders"] },
  { id: "approval-flow", name: "Approval Flow", icon: "A", desc: "Unified approval flow plugin.", permissions: ["write:approval"] },
  { id: "logi-tracking", name: "Logistics Tracking", icon: "L", desc: "Cross-carrier shipment card.", permissions: ["read:shipments"] },
];

const STATS_ROWS = [
  { id: "sales.metric-card", name: "sales.metric-card", calls: "128,412", err: "0.08%", p95: "182ms", trend: "0,16 12,12 24,14 36,10 48,8 60,6 72,4" },
  { id: "sales.trend-chart", name: "sales.trend-chart", calls: "96,224", err: "0.12%", p95: "244ms", trend: "0,14 12,12 24,10 36,12 48,10 60,8 72,10" },
  { id: "sales.order-list", name: "sales.order-list", calls: "48,102", err: "0.34%", p95: "312ms", trend: "0,10 12,12 24,10 36,14 48,12 60,10 72,12" },
];

const ERROR_ROWS = [
  { id: "err_1", title: "TypeError: cannot read props of undefined", componentId: "logi.tracking-card@1.1.0", detail: "42 hits from fluxProxy frame 1.", severity: "critical" as const },
  { id: "err_2", title: "SchemaError: dataSource.query not authorized", componentId: "sales.order-list@1.1.5", detail: "12 blocked by gateway; declare permission in Studio-biz.", severity: "warn" as const },
  { id: "err_3", title: "TimeoutError: fetch/sales_query 3s", componentId: "sales.trend-chart@2.1.0", detail: "Upstream timeout 4 hits; enable cache fallback.", severity: "warn" as const },
  { id: "err_4", title: "ValidationError: props.value NaN", componentId: "sales.metric-card@1.0.3", detail: "3 hits from Studio preview.", severity: "info" as const },
];

type ErrorSeverity = 'all' | 'critical' | 'warn' | 'info';
const ERROR_FILTERS: Array<{ id: ErrorSeverity; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'critical', label: '严重' },
  { id: 'warn', label: '警告' },
  { id: 'info', label: '信息' },
];

const FEEDBACK_ROWS = [
  { id: "fb_1", subject: "Add editable target to metric-card", author: "Wang Fang / East sales", text: "Frequently need to tweak target for live demos.", status: "open" as const },
  { id: "fb_2", subject: "Order list CSV export", author: "Li Qiang / South sales", text: "End-of-month reconciliation.", status: "open" as const },
  { id: "fb_3", subject: "Order card status colors", author: "Zhao Min / support", text: "Now aligned to accent-warn.", status: "closed" as const },
];

const DOC_LINKS = [
  { title: "SDK integration", href: `${APP_URLS.docs()}#sdk`, desc: "Mount FluxUIProvider + FluxUIRenderer in a host app." },
  { title: "Component spec", href: `${APP_URLS.docs()}#component-spec`, desc: "manifest / propsSchema / builderConfig / actions contract." },
  { title: "Studio manual", href: `${APP_URLS.docs()}#studio`, desc: "Developer vs business Studio differences and shortcuts." },
  { title: "CLI reference", href: `${APP_URLS.docs()}#cli`, desc: "hermes-flux init / dev / build / submit / dev-override." },
  { title: "MCP / Tool integration", href: `${APP_URLS.docs()}#mcp`, desc: "How to register flux_ui.render / flux_ui.emit on the Hermes side." },
];

function componentStatusKind(status: string): StatusKind {
  if (status === "published") return "published";
  if (status === "canary" || status === "reviewing") return "reviewing";
  if (status === "disabled") return "fail";
  return "passed";
}

function componentStatusLabel(status: string): string {
  if (status === "published") return "已发布";
  if (status === "canary") return "灰度中";
  if (status === "reviewing") return "审核中";
  if (status === "disabled") return "已下线";
  return status;
}

function NavHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="v05-page-head">
      <div>
        <h1>{title}</h1>
        <p>{hint}</p>
      </div>
    </div>
  );
}

export function NavWorkspace({ activeId, localSubs, onSelectSubmissions }: NavWorkspaceProps) {
  switch (activeId) {
    case "components": return <ComponentsPane />;
    case "templates": return <TemplatesPane />;
    case "plugins": return <PluginsPane />;
    case "override": return <DevOverridePane />;
    case "canary": return <CanaryPane />;
    case "history": return <HistoryPane localSubs={localSubs} onSelectSubmissions={onSelectSubmissions} />;
    case "stats": return <StatsPane />;
    case "errors": return <ErrorsPane />;
    case "feedback": return <FeedbackPane />;
    case "cli": return <CliTokensPane />;
    case "docs": return <DocsPane />;
    default: return <div style={{ padding: 24 }}>未知的导航项。</div>;
  }
}

function ComponentsPane() {
  return (
    <>
      <NavHead title="🧩 我的组件" hint="Registry 视角展示当前开发者名下所有已注册组件；点击行进入 Studio 或详情页。" />
      <div className="v05-panel" data-testid="nav-components">
        <DataTable
          rows={COMPONENT_ROWS}
          rowKey={(row) => row.id}
          columns={[
            { key: "name", header: "组件", render: (row) => (
              <div className="v05-comp-cell">
                <div className="v05-comp-thumb">{row.icon}</div>
                <div>
                  <b>{row.name}</b>
                  <div className="v05-comp-id">{row.id}</div>
                </div>
              </div>
            ) },
            { key: "version", header: "版本", render: (row) => row.version },
            { key: "status", header: "状态", render: (row) => (
              <StatusBadge kind={componentStatusKind(row.status)} label={componentStatusLabel(row.status)} />
            ) },
            { key: "calls", header: "30 日调用", render: (row) => <b>{row.calls}</b> },
            { key: "errorRate", header: "错误率", render: (row) => row.errorRate },
            { key: "score", header: "评分", render: (row) => row.score },
            { key: "actions", header: "", render: (row) => (
              <a
                className="btn btn-ghost"
                style={{ padding: "4px 10px", fontSize: 12 }}
                href={`${APP_URLS.web()}/components/${row.id}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`nav-component-open-${row.id}`}
              >
                详情 →
              </a>
            ) },
          ]}
        />
      </div>
    </>
  );
}

function TemplatesPane() {
  return (
    <>
      <NavHead title="🧱 模板中心" hint="业务方在 Studio-biz 组装的模板，可复制卡片布局或一键克隆到自己的画布。" />
      <div className="v05-panel" data-testid="nav-templates">
        <div className="v05-panel-body">
          <ul className="nav-list">
            {TEMPLATE_ROWS.map((tpl) => (
              <li key={tpl.id} className="nav-list-item" data-testid={`nav-template-${tpl.id}`}>
                <div className="nav-list-icon">{tpl.icon}</div>
                <div className="nav-list-body">
                  <div className="nav-list-title">{tpl.name}<small>{tpl.id}</small></div>
                  <div className="nav-list-desc">{tpl.desc}</div>
                </div>
                <a
                  className="btn btn-primary"
                  style={{ padding: "6px 14px", fontSize: 12 }}
                  href={APP_URLS.studioBiz()}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  去搭建 →
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

function PluginsPane() {
  type PluginState = 'not-installed' | 'installed-disabled' | 'installed-enabled';
  const initialStates = (): Record<string, PluginState> => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('flux-plugin-states');
      if (raw) return JSON.parse(raw) as Record<string, PluginState>;
    } catch { /* ignore */ }
    // Seed the first plugin as enabled so the pane demos a realistic mix.
    return {
      'sales-insight-plugin': 'installed-enabled',
      'approval-flow': 'installed-disabled',
      'logi-tracking': 'not-installed',
    };
  };
  const [states, setStates] = useState<Record<string, PluginState>>(initialStates);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (msg: string): void => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2000);
  };
  const persist = (next: Record<string, PluginState>): void => {
    setStates(next);
    try {
      window.localStorage.setItem('flux-plugin-states', JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const install = (id: string, name: string): void => {
    persist({ ...states, [id]: 'installed-enabled' });
    flash(`已安装并启用 · ${name}`);
  };
  const toggle = (id: string, name: string): void => {
    const cur = states[id];
    if (cur === 'installed-enabled') {
      persist({ ...states, [id]: 'installed-disabled' });
      flash(`已停用 · ${name}`);
    } else if (cur === 'installed-disabled') {
      persist({ ...states, [id]: 'installed-enabled' });
      flash(`已启用 · ${name}`);
    }
  };
  const uninstall = (id: string, name: string): void => {
    persist({ ...states, [id]: 'not-installed' });
    flash(`已卸载 · ${name}`);
  };
  return (
    <>
      <NavHead title="🔌 我的插件" hint="包含 Cards / Tools / Templates 的复合能力包；权限声明由平台审核。" />
      <div className="v05-panel" data-testid="nav-plugins">
        <div className="v05-panel-body">
          <ul className="nav-list">
            {PLUGIN_ROWS.map((plugin) => {
              const state = states[plugin.id] ?? 'not-installed';
              const enabled = state === 'installed-enabled';
              const installed = state !== 'not-installed';
              const label =
                state === 'installed-enabled'
                  ? '已启用'
                  : state === 'installed-disabled'
                    ? '已停用'
                    : '未安装';
              return (
                <li
                  key={plugin.id}
                  className="nav-list-item"
                  data-testid={`nav-plugin-${plugin.id}`}
                >
                  <div className="nav-list-icon">{plugin.icon}</div>
                  <div className="nav-list-body">
                    <div className="nav-list-title">
                      {plugin.name}<small>{plugin.id}</small>
                    </div>
                    <div className="nav-list-desc">
                      {plugin.desc} · 权限 {plugin.permissions.join(' / ')}
                    </div>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexShrink: 0,
                    }}
                  >
                    <StatusBadge
                      kind={enabled ? 'published' : installed ? 'reviewing' : 'fail'}
                      label={label}
                    />
                    {installed ? (
                      <>
                        <button
                          className="btn btn-ghost"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                          data-testid={`plugin-toggle-${plugin.id}`}
                          onClick={() => toggle(plugin.id, plugin.name)}
                          aria-pressed={enabled}
                        >
                          {enabled ? '停用' : '启用'}
                        </button>
                        <button
                          className="btn btn-ghost"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                          data-testid={`plugin-uninstall-${plugin.id}`}
                          onClick={() => uninstall(plugin.id, plugin.name)}
                        >
                          卸载
                        </button>
                      </>
                    ) : (
                      <button
                        className="btn btn-primary"
                        style={{ padding: '6px 14px', fontSize: 12 }}
                        data-testid={`plugin-install-${plugin.id}`}
                        onClick={() => install(plugin.id, plugin.name)}
                      >
                        安装
                      </button>
                    )}
                    <a
                      className="btn btn-ghost"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      href={`${APP_URLS.web()}/plugins/${plugin.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`plugin-market-${plugin.id}`}
                    >
                      在市场查看 →
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
          {toast ? (
            <div className="studio-toast" data-testid="plugins-toast">
              {toast}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function DevOverridePane() {
  const [componentId, setComponentId] = useState("sales.metric-card");
  const [remote, setRemote] = useState("http://localhost:3101/remoteEntry.js");
  const [overrides, setOverrides] = useState<
    Array<{
      id: string;
      componentId: string;
      remote: string;
      owner: string;
      ts: string;
      enabled?: boolean;
    }>
  >(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("flux-dev-overrides");
      if (raw) return JSON.parse(raw) as never;
    } catch { /* ignore */ }
    return [
      { id: "ov_1", componentId: "sales.metric-card", remote: "http://localhost:3101/remoteEntry.js", owner: "zhangwei@jd", ts: "2026-07-16 21:30", enabled: true },
    ];
  });
  const [toast, setToast] = useState<string | null>(null);
  const registerOverride = (): void => {
    if (!componentId.trim() || !remote.trim()) {
      setToast("组件名或本地 remote 不能为空");
      window.setTimeout(() => setToast(null), 2400);
      return;
    }
    const next = [
      { id: `ov_${Date.now()}`, componentId: componentId.trim(), remote: remote.trim(), owner: "zhangwei@jd", ts: new Date().toLocaleString("zh-CN"), enabled: true },
      ...overrides,
    ];
    setOverrides(next);
    try { window.localStorage.setItem("flux-dev-overrides", JSON.stringify(next)); } catch { /* ignore */ }
    setToast(`已注册 dev-override · ${componentId}`);
    window.setTimeout(() => setToast(null), 2400);
  };
  const removeOverride = (id: string): void => {
    const next = overrides.filter((o) => o.id !== id);
    setOverrides(next);
    try { window.localStorage.setItem("flux-dev-overrides", JSON.stringify(next)); } catch { /* ignore */ }
    setToast("已删除 override");
    window.setTimeout(() => setToast(null), 1800);
  };
  const toggleOverride = (id: string): void => {
    const next = overrides.map((o) =>
      o.id === id ? { ...o, enabled: !(o.enabled ?? true) } : o,
    );
    setOverrides(next);
    try {
      window.localStorage.setItem("flux-dev-overrides", JSON.stringify(next));
    } catch {
      /* ignore */
    }
    const target = next.find((o) => o.id === id);
    setToast(target?.enabled ? '已启用 override' : '已停用 override');
    window.setTimeout(() => setToast(null), 1800);
  };
  return (
    <>
      <NavHead title="🧪 Dev Override" hint="将本地开发中的 remoteEntry 挂到 Registry，仅对当前开发者可见。" />
      <div className="v05-panel" data-testid="nav-override">
        <div className="v05-panel-body" style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr auto", gap: 8, alignItems: "center" }}>
            <input value={componentId} onChange={(e) => setComponentId(e.target.value)} placeholder="组件名，例如 sales.metric-card" data-testid="override-component" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 6 }} />
            <input value={remote} onChange={(e) => setRemote(e.target.value)} placeholder="http://localhost:3101/remoteEntry.js" data-testid="override-remote" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 6 }} />
            <button className="btn btn-primary" onClick={registerOverride} data-testid="override-register" style={{ padding: "8px 16px" }}>注册</button>
          </div>
          <ul className="nav-list" data-testid="override-list">
            {overrides.length === 0 ? (
              <li style={{ padding: "16px 0", color: "var(--ink-4)" }}>还没有 Dev Override。</li>
            ) : overrides.map((o) => {
              const enabled = o.enabled ?? true;
              return (
                <li key={o.id} className="nav-list-item" data-testid={`override-item-${o.id}`}>
                  <div className="nav-list-icon" style={{ opacity: enabled ? 1 : 0.4 }}>D</div>
                  <div className="nav-list-body">
                    <div className="nav-list-title">
                      {o.componentId}<small>{o.remote}</small>
                    </div>
                    <div className="nav-list-desc">{o.owner} · {o.ts}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <StatusBadge kind={enabled ? 'published' : 'reviewing'} label={enabled ? '启用中' : '已停用'} />
                    <button
                      className="btn btn-ghost"
                      style={{ padding: "6px 12px", fontSize: 12 }}
                      data-testid={`override-toggle-${o.id}`}
                      onClick={() => toggleOverride(o.id)}
                      aria-pressed={enabled}
                    >
                      {enabled ? '停用' : '启用'}
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ padding: "6px 12px", fontSize: 12 }}
                      data-testid={`override-delete-${o.id}`}
                      onClick={() => removeOverride(o.id)}
                    >
                      删除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {toast ? <div className="studio-toast" data-testid="override-toast">{toast}</div> : null}
        </div>
      </div>
    </>
  );
}

function CanaryPane() {
  const [percent, setPercent] = useState(20);
  const [stage, setStage] = useState<"20%" | "50%" | "100%">("20%");
  const [rolledBack, setRolledBack] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const bump = (msg: string): void => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };
  const advance = (): void => {
    if (stage === "20%") { setStage("50%"); setPercent(50); bump("已推进灰度到 50%"); }
    else if (stage === "50%") { setStage("100%"); setPercent(100); bump("已全量发布"); }
    else bump("已经是全量阶段");
  };
  const rollback = (): void => {
    setStage("20%"); setPercent(0); setRolledBack(true); bump("已回滚到上一稳定版本");
  };
  return (
    <>
      <NavHead title="🚀 灰度与回滚" hint="面向已发布组件的分批放量与一键回滚；数据面对齐 Observatory KPI。" />
      <div className="v05-panel" data-testid="nav-canary">
        <div className="v05-panel-body" style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <b>logi.tracking-card@1.1.0</b>
            <StatusBadge kind={rolledBack ? "fail" : "reviewing"} label={rolledBack ? "已回滚" : `灰度 ${stage}`} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div className="v05-usage-row" style={{ flex: 1 }}>
              <span className="name">当前放量</span>
              <span className="bar"><span style={{ width: `${percent}%` }} /></span>
              <span className="val">{percent}%</span>
            </div>
            <button className="btn btn-primary" onClick={advance} data-testid="canary-advance" disabled={stage === "100%"}>推进灰度 →</button>
            <button className="btn btn-ghost" onClick={rollback} data-testid="canary-rollback">回滚</button>
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-4)" }}>灰度阶段：20% → 50% → 100%。当错误率超阈值时建议先点击「回滚」再排查。</div>
          {toast ? <div className="studio-toast" data-testid="canary-toast">{toast}</div> : null}
        </div>
      </div>
    </>
  );
}

function HistoryPane({ localSubs, onSelectSubmissions }: { localSubs: NavLocalSubmission[]; onSelectSubmissions: () => void }) {
  return (
    <>
      <NavHead title="📜 发布历史" hint="从 gateway /publish/list 拉取的最近发布记录，与 Studio/Studio-biz 提交时间轴合并。" />
      <div className="v05-panel" data-testid="nav-history">
        <div className="v05-panel-body">
          {localSubs.length === 0 ? (
            <div style={{ padding: "24px 0", color: "var(--ink-4)" }}>
              暂无发布记录。回到
              {" "}
              <a href="#" onClick={(e) => { e.preventDefault(); onSelectSubmissions(); }}>提交与审核</a>
              {" "}
              查看待处理项。
            </div>
          ) : (
            <ul className="nav-list">
              {localSubs.map((sub, i) => (
                <li key={`${sub.source}-${i}`} className="nav-list-item">
                  <div className="nav-list-icon">{sub.source === "studio" ? "S" : "B"}</div>
                  <div className="nav-list-body">
                    <div className="nav-list-title">
                      {sub.source === "studio" ? "Studio · 提交审核" : "Studio-biz · 发布"}
                      {sub.title ? <small>{sub.title}</small> : null}
                    </div>
                    <div className="nav-list-desc">
                      {sub.nodes} 张卡片 · {new Date(sub.submittedAt).toLocaleString("zh-CN")}
                    </div>
                  </div>
                  <StatusBadge kind="reviewing" label={sub.source === "studio" ? "待审核" : "已发布 (本地)"} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

function StatsPane() {
  const [sortKey, setSortKey] = useState<'calls' | 'err' | 'p95'>('calls');
  const parseNum = (v: string): number => Number(v.replace(/[^0-9.]/g, '')) || 0;
  const rows = [...STATS_ROWS].sort((a, b) => parseNum(b[sortKey]) - parseNum(a[sortKey]));
  const SORTS: Array<{ id: 'calls' | 'err' | 'p95'; label: string }> = [
    { id: 'calls', label: '按调用量' },
    { id: 'err', label: '按错误率' },
    { id: 'p95', label: '按 P95 延迟' },
  ];
  return (
    <>
      <NavHead title="📊 调用统计" hint="按组件维度的近 30 日调用量、错误率、平均延迟。数据源为 Observatory 汇总。" />
      <div className="v05-panel" data-testid="nav-stats">
        <div style={{ display: 'flex', gap: 8, padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              data-testid={`stats-sort-${s.id}`}
              className={`pill${sortKey === s.id ? ' on' : ''}`}
              onClick={() => setSortKey(s.id)}
              style={{ padding: '4px 12px' }}
            >
              {s.label}
            </button>
          ))}
          <small data-testid="stats-sort-label" style={{ marginLeft: 'auto', color: 'var(--ink-4)' }}>当前 · {SORTS.find((s) => s.id === sortKey)?.label}</small>
        </div>
        <DataTable
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            { key: "name", header: "组件", render: (row) => <b>{row.name}</b> },
            { key: "calls", header: "调用量", render: (row) => row.calls },
            { key: "err", header: "错误率", render: (row) => row.err },
            { key: "p95", header: "P95 延迟", render: (row) => row.p95 },
            { key: "trend", header: "趋势", render: (row) => (
              <svg width={80} height={20} viewBox="0 0 80 20">
                <polyline points={row.trend} fill="none" stroke="var(--jd-red)" strokeWidth={1.5} />
              </svg>
            ) },
          ]}
        />
      </div>
    </>
  );
}

function ErrorsPane() {
  const [severity, setSeverity] = useState<ErrorSeverity>('all');
  const [ackedIds, setAckedIds] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);
  const filtered = severity === 'all' ? ERROR_ROWS : ERROR_ROWS.filter((e) => e.severity === severity);
  const ack = (id: string, title: string): void => {
    setAckedIds((prev) => ({ ...prev, [id]: true }));
    setToast(`已确认 · ${title}`);
    window.setTimeout(() => setToast(null), 1800);
  };
  return (
    <>
      <NavHead title="🐞 错误监控" hint="最近告警与错误堆栈样本；点击行跳转 Observatory 观察实时流。" />
      <div className="v05-panel" data-testid="nav-errors">
        <div className="v05-panel-head" style={{ display: 'flex', gap: 8, padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
          {ERROR_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`errors-filter-${f.id}`}
              className={`pill${severity === f.id ? ' on' : ''}`}
              onClick={() => setSeverity(f.id)}
              style={{ padding: '4px 12px' }}
            >
              {f.label}
              <small style={{ marginLeft: 6, opacity: 0.6 }}>
                {f.id === 'all' ? ERROR_ROWS.length : ERROR_ROWS.filter((e) => e.severity === f.id).length}
              </small>
            </button>
          ))}
          <small style={{ marginLeft: 'auto', color: 'var(--ink-4)' }} data-testid="errors-count">共 {filtered.length} 条</small>
        </div>
        <div className="v05-panel-body">
          <ul className="nav-list" data-testid="errors-list">
            {filtered.length === 0 ? (
              <li className="nav-list-item" data-testid="errors-empty" style={{ color: 'var(--ink-4)' }}>此严重级别下暂无告警</li>
            ) : null}
            {filtered.map((e) => (
              <li key={e.id} className="nav-list-item" data-testid={`errors-row-${e.id}`}>
                <div className="nav-list-icon" style={{ background: e.severity === 'critical' ? '#FDECEE' : e.severity === 'warn' ? '#FFF3E0' : '#EEF3FF', color: e.severity === 'critical' ? 'var(--jd-red)' : e.severity === 'warn' ? '#B36B00' : '#3159C4' }}>!</div>
                <div className="nav-list-body">
                  <div className="nav-list-title">{e.title}<small>{e.componentId}</small></div>
                  <div className="nav-list-desc">{e.detail}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  data-testid={`errors-ack-${e.id}`}
                  onClick={() => ack(e.id, e.title)}
                  disabled={!!ackedIds[e.id]}
                  style={{ padding: '6px 12px', fontSize: 12, marginRight: 8 }}
                >
                  {ackedIds[e.id] ? '已确认' : '确认'}
                </button>
                <a
                  className="btn btn-ghost"
                  style={{ padding: "6px 14px", fontSize: 12 }}
                  href={APP_URLS.observatory() + "?filter=error"}
                >
                  查看流 →
                </a>
              </li>
            ))}
          </ul>
          {toast ? <div className="studio-toast" data-testid="errors-toast">{toast}</div> : null}
        </div>
      </div>
    </>
  );
}

function FeedbackPane() {
  const [rows, setRows] = useState(() => FEEDBACK_ROWS.map((r) => ({ ...r, reply: '' as string })));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const sendReply = (id: string): void => {
    const text = (draft[id] ?? '').trim();
    if (!text) return;
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, reply: text, status: 'closed' as const } : r));
    setDraft((prev) => ({ ...prev, [id]: '' }));
    setToast('已回复 · 反馈状态变更为已解决');
    window.setTimeout(() => setToast(null), 2000);
  };
  const reopen = (id: string): void => {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, status: 'open' as const, reply: '' } : r));
    setToast('已重新打开反馈');
    window.setTimeout(() => setToast(null), 1600);
  };
  return (
    <>
      <NavHead title="👥 用户反馈" hint="业务方与终端用户提交的组件反馈，可以直接 @ 组件负责人跟进。" />
      <div className="v05-panel" data-testid="nav-feedback">
        <div className="v05-panel-body">
          <ul className="nav-list" data-testid="feedback-list">
            {rows.map((f) => (
              <li key={f.id} className="nav-list-item" data-testid={`feedback-row-${f.id}`} style={{ alignItems: 'flex-start' }}>
                <div className="nav-list-icon">F</div>
                <div className="nav-list-body" style={{ display: 'grid', gap: 6 }}>
                  <div className="nav-list-title">{f.subject}<small>{f.author}</small></div>
                  <div className="nav-list-desc">{f.text}</div>
                  {f.reply ? (
                    <div className="nav-list-desc" data-testid={`feedback-reply-${f.id}`} style={{ background: 'var(--flux-color-panel-2, #f7f8fa)', borderLeft: '2px solid var(--jd-red)', padding: '6px 10px', borderRadius: 4 }}>
                      <strong>回复：</strong>{f.reply}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <input
                        type="text"
                        placeholder="输入回复…"
                        value={draft[f.id] ?? ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [f.id]: e.target.value }))}
                        data-testid={`feedback-input-${f.id}`}
                        style={{ flex: 1, padding: '6px 10px', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }}
                        onKeyDown={(e) => { if (e.key === 'Enter') sendReply(f.id); }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        data-testid={`feedback-send-${f.id}`}
                        onClick={() => sendReply(f.id)}
                        disabled={!((draft[f.id] ?? '').trim())}
                        style={{ padding: '6px 14px', fontSize: 12 }}
                      >
                        回复
                      </button>
                    </div>
                  )}
                </div>
                <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                  <StatusBadge kind={f.status === "closed" ? "passed" : "reviewing"} label={f.status === "closed" ? "已解决" : "跟进中"} />
                  {f.status === 'closed' ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      data-testid={`feedback-reopen-${f.id}`}
                      onClick={() => reopen(f.id)}
                      style={{ padding: '4px 10px', fontSize: 11 }}
                    >
                      重新打开
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {toast ? <div className="studio-toast" data-testid="feedback-toast">{toast}</div> : null}
        </div>
      </div>
    </>
  );
}

function CliTokensPane() {
  const [tokens, setTokens] = useState<Array<{ id: string; name: string; created: string; masked: string }>>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("flux-cli-tokens");
      if (raw) return JSON.parse(raw) as never;
    } catch { /* ignore */ }
    return [
      { id: "tok_default", name: "本机开发", created: "2026-07-15 10:12", masked: "hf-live-****-****-1a2b" },
    ];
  });
  const [name, setName] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const create = (): void => {
    if (!name.trim()) { setToast("请输入 Token 名称"); window.setTimeout(() => setToast(null), 1800); return; }
    const t = { id: `tok_${Date.now()}`, name: name.trim(), created: new Date().toLocaleString("zh-CN"), masked: `hf-live-****-****-${Math.random().toString(36).slice(2, 6)}` };
    const next = [t, ...tokens];
    setTokens(next);
    try { window.localStorage.setItem("flux-cli-tokens", JSON.stringify(next)); } catch { /* ignore */ }
    setName("");
    setToast(`已生成 CLI Token · ${t.name}（请立即复制）`);
    window.setTimeout(() => setToast(null), 2400);
  };
  const revoke = (id: string): void => {
    const next = tokens.filter((t) => t.id !== id);
    setTokens(next);
    try { window.localStorage.setItem("flux-cli-tokens", JSON.stringify(next)); } catch { /* ignore */ }
    setToast("已吊销 Token");
    window.setTimeout(() => setToast(null), 1800);
  };
  return (
    <>
      <NavHead title="⚙️ CLI 令牌" hint="hermes-flux CLI 使用的鉴权 Token；生成后仅展示一次，请立即复制。" />
      <div className="v05-panel" data-testid="nav-cli">
        <div className="v05-panel-body" style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token 名称，例如 CI/CD" data-testid="cli-name" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 6 }} />
            <button className="btn btn-primary" onClick={create} data-testid="cli-create" style={{ padding: "8px 16px" }}>生成 Token</button>
          </div>
          <ul className="nav-list" data-testid="cli-list">
            {tokens.map((t) => (
              <li key={t.id} className="nav-list-item" data-testid={`cli-token-${t.id}`}>
                <div className="nav-list-icon">T</div>
                <div className="nav-list-body">
                  <div className="nav-list-title">{t.name}<small>{t.masked}</small></div>
                  <div className="nav-list-desc">创建于 {t.created}</div>
                </div>
                <button className="btn btn-ghost" style={{ padding: "6px 14px", fontSize: 12 }} onClick={() => revoke(t.id)}>吊销</button>
              </li>
            ))}
          </ul>
          {toast ? <div className="studio-toast" data-testid="cli-toast">{toast}</div> : null}
        </div>
      </div>
    </>
  );
}

function DocsPane() {
  return (
    <>
      <NavHead title="📚 文档中心" hint="常用开发指南直达；点击卡片跳转开放平台文档。" />
      <div className="v05-panel" data-testid="nav-docs">
        <div className="v05-panel-body">
          <ul className="nav-list">
            {DOC_LINKS.map((d) => (
              <li key={d.title} className="nav-list-item">
                <div className="nav-list-icon">📖</div>
                <div className="nav-list-body">
                  <div className="nav-list-title">{d.title}<small>{d.href}</small></div>
                  <div className="nav-list-desc">{d.desc}</div>
                </div>
                <a
                  className="btn btn-ghost"
                  style={{ padding: "6px 14px", fontSize: 12 }}
                  href={d.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  阅读 →
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
