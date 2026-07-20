import { useEffect, useMemo, useRef, useState } from "react";
import "./v10.css";

/**
 * Real-time StreamEvent feed. Subscribes to `${GATEWAY_HTTP}/events` (SSE)
 * so the Observatory shows what the gateway actually emits instead of the
 * hard-coded demo array. Falls back to a seed roster while the connection
 * is establishing so the shell never looks empty in offline dev.
 */
/**
 * Gateway HTTP base URL for the Observatory SSE stream. See `DevCenter.tsx`
 * for the precedence rules — `?gateway=` on the URL beats env, env beats
 * default. Keeping the two resolvers in sync so the operator can switch
 * both admin surfaces with a single query param.
 */
function resolveGatewayHttp(): string {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("gateway");
    if (q) return q.replace(/^ws/, "http").replace(/\/flux(\?.*)?$/, "");
  }
  return (
    (import.meta.env.VITE_GATEWAY_HTTP as string | undefined) ??
    "http://127.0.0.1:8787"
  );
}
const GATEWAY_HTTP = resolveGatewayHttp();

type LiveEvent = {
  time: string;
  seq: string;
  type: string;
  typeClass: string;
  body: React.ReactNode;
  sessionShort: string;
  sessionId: string;
  raw?: unknown;
};

const SEED_EVENTS: LiveEvent[] = [
  {
    time: "—",
    seq: "?",
    type: "session.open",
    typeClass: "",
    sessionShort: "gateway",
    sessionId: "gateway",
    body: (
      <>正在连接 <span className="name">GET {GATEWAY_HTTP}/events</span> …</>
    ),
  },
];

function shortSession(id: string): string {
  return id.length > 12 ? id.slice(-8) : id;
}

function classifyEvent(kind: string): string {
  if (kind.startsWith("ui.")) return "ui";
  if (kind.startsWith("tool.")) return "tool";
  if (kind === "error") return "err";
  return "";
}

function renderEventBody(
  sessionId: string,
  event: Record<string, unknown>,
): React.ReactNode {
  const k = String(event["kind"] ?? "");
  const short = shortSession(sessionId);
  switch (k) {
    case "session.open":
      return (
        <><b>{short}</b> platform=<span className="name">flux_ui</span></>
      );
    case "text.delta": {
      const t = String(event["text"] ?? "").slice(0, 80);
      return <>{short} · &quot;{t}{t.length >= 80 ? "…" : ""}&quot;</>;
    }
    case "ui.start":
      return (
        <>{short} · <span className="name">{String(event["component"] ?? "?")}</span> resolved</>
      );
    case "ui.patch":
      return <>{short} · card {String(event["id"] ?? "?")} · patch</>;
    case "ui.done":
      return <>{short} · card {String(event["id"] ?? "?")} done</>;
    case "tool.start":
      return (
        <>{short} · <span className="name">{String(event["tool"] ?? event["name"] ?? "tool")}</span></>
      );
    case "tool.result": {
      const result = (event["result"] as Record<string, unknown>) ?? {};
      const rows = result["rows"] ?? "?";
      const dur = result["durationMs"] ?? "?";
      return (
        <>{short} · <span className="name">{String(event["tool"] ?? "tool")}</span> · {String(rows)} rows / {String(dur)}ms</>
      );
    }
    case "error":
      return (
        <>{short} · <b style={{ color: "#FF6B6B" }}>Error</b> {String(event["code"] ?? event["message"] ?? "unknown")}</>
      );
    default:
      return <>{short} · {k}</>;
  }
}

function useLiveEvents(): { events: LiveEvent[]; connected: boolean } {
  const [events, setEvents] = useState<LiveEvent[]>(SEED_EVENTS);
  const [connected, setConnected] = useState(false);
  const eventCountRef = useRef(0);
  useEffect(() => {
    let cancelled = false;
    let es: EventSource | null = null;
    const url = `${GATEWAY_HTTP}/events`;
    try {
      es = new EventSource(url);
    } catch {
      return () => undefined;
    }
    es.addEventListener("hello", () => setConnected(true));
    es.onopen = () => setConnected(true);
    es.onmessage = (msg) => {
      if (cancelled) return;
      try {
        const parsed = JSON.parse(msg.data) as {
          sessionId: string;
          event: Record<string, unknown>;
        };
        const kind = String(parsed.event["kind"] ?? "");
        const seq = String(parsed.event["seq"] ?? eventCountRef.current++);
        const time = new Date(String(parsed.event["ts"] ?? Date.now())).toLocaleTimeString();
        const entry: LiveEvent = {
          time,
          seq,
          type: kind,
          typeClass: classifyEvent(kind),
          sessionShort: shortSession(parsed.sessionId),
          sessionId: parsed.sessionId,
          body: renderEventBody(parsed.sessionId, parsed.event),
          raw: parsed.event,
        };
        setEvents((prev) => [entry, ...prev].slice(0, 40));
      } catch {
        /* ignore malformed */
      }
    };
    es.onerror = () => {
      setConnected(false);
    };
    return () => {
      cancelled = true;
      es?.close();
    };
  }, []);
  return { events, connected };
}

const CITIES: Array<[string, string, string]> = [
  ["70%", "50%", "上海 · 1,842"],
  ["60%", "60%", "杭州 · 1,208"],
  ["55%", "70%", "广州 · 984"],
  ["45%", "35%", "北京 · 1,412"],
  ["30%", "55%", "成都 · 648"],
  ["22%", "70%", "昆明 · 262"],
  ["52%", "52%", "武汉 · 522"],
  ["68%", "75%", "深圳 · 892"],
  ["20%", "32%", "乌鲁木齐 · 62"],
  ["78%", "20%", "沈阳 · 344"],
];

/**
 * Derive a stable, deterministic set of per-node metrics from the city label
 * so clicking a heat-map node opens a real detail panel instead of doing
 * nothing. The session count is parsed from the label; the rest are derived
 * so they stay consistent across renders.
 */
function cityMetrics(label: string): {
  name: string;
  sessions: number;
  errorRate: string;
  p95: number;
  cards: number;
} {
  const [name, countRaw] = label.split("·").map((s) => s.trim());
  const sessions = Number((countRaw ?? "0").replace(/,/g, "")) || 0;
  // Deterministic hash from the name for the derived fields.
  let h = 0;
  for (let i = 0; i < (name ?? "").length; i++) h = (h * 31 + (name ?? "").charCodeAt(i)) >>> 0;
  const errorRate = ((h % 45) / 100).toFixed(2);
  const p95 = 90 + (h % 160);
  const cards = Math.round(sessions * (0.2 + (h % 30) / 100));
  return { name: name ?? label, sessions, errorRate, p95, cards };
}

function BigMetric({ label, value, trend, hi, green, spark }: { label: string; value: string; trend: string; hi?: boolean; green?: boolean; spark?: "red" | "green" }) {
  return (
    <div className={`v10-big-metric${hi ? " hi" : ""}`}>
      <div className="lbl">{label}</div>
      <div className={`val${hi ? " red" : ""}`} style={green ? { color: "#22C77E" } : undefined}>
        {value}
        <span className="trend">{trend}</span>
      </div>
      {spark ? (
        <svg className="spark" width="80" height="30" viewBox="0 0 80 30" aria-hidden="true">
          <polyline fill="none" stroke={spark === "red" ? "#E1251B" : "#22C77E"} strokeWidth="1.5" points="0,25 10,20 20,22 30,14 40,16 50,8 60,10 70,4 80,6" />
        </svg>
      ) : null}
    </div>
  );
}

export function Observatory() {
  const { events, connected } = useLiveEvents();
  const [filter, setFilter] = useState<"all" | "ui" | "tool" | "err">("all");
  const [sessionQ, setSessionQ] = useState<string>("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string>("");
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [componentQ, setComponentQ] = useState<string | null>(null);
  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2400);
  };
  const filtered = useMemo(() => {
    let base = events;
    if (filter !== "all") base = base.filter((e) => e.typeClass === filter);
    const q = sessionQ.trim().toLowerCase();
    if (q) {
      base = base.filter((e) => {
        return (
          e.sessionId.toLowerCase().includes(q) ||
          e.sessionShort.toLowerCase().includes(q)
        );
      });
    }
    if (componentQ) {
      base = base.filter((e) => {
        const raw = (e.raw as Record<string, unknown> | undefined) ?? {};
        const comp = String(raw["component"] ?? raw["tool"] ?? raw["name"] ?? "");
        return comp.includes(componentQ);
      });
    }
    return base;
  }, [events, filter, sessionQ, componentQ]);
  const eventsPerMin = events.length; // ceiling by buffer size, good enough for a live indicator

  // ESC collapses any expanded row so keyboard users can escape the raw JSON.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && expandedKey) {
        setExpandedKey(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expandedKey]);

  const copyRaw = async (raw: unknown, seq: string) => {
    const text = JSON.stringify(raw ?? {}, null, 2);
    try {
      await navigator.clipboard?.writeText(text);
      flashToast(`已复制 · seq ${seq}`);
    } catch {
      flashToast(`复制失败 · seq ${seq}`);
    }
  };
  return (
    <div className="v10-screen">
      <header className="v10-top">
        <div className="v10-brand">
          <div className="v10-brand-mark">HF</div>
          Hermes-Flux <span className="v10-brand-lbl">Real-time Observatory</span>
        </div>
        <div className="v10-top-live" data-testid="obs-live-badge">
          {connected ? "LIVE · 已连接" : "LIVE · 断线（重试中）"}
        </div>
        <div className="v10-top-clock">2026-07-16 · 06:15:11 GMT+8<small>uptime 42d 7h</small></div>
      </header>

      <aside className="v10-side">
        <h4>核心 KPI</h4>
        <div className="v10-side-metric"><div className="lbl">当前活跃会话</div><div className="val">8,421 <small>↑ 12%</small></div></div>
        <div className="v10-side-metric"><div className="lbl">当前渲染中的卡片</div><div className="val">2,166 <small>↑ 4%</small></div></div>
        <div className="v10-side-metric"><div className="lbl">分钟级 StreamEvent</div><div className="val">184K <small>↑ 6%</small></div></div>

        <h4 style={{ marginTop: 20 }}>🔥 热门组件</h4>
        {[
          ["sales.metric-card", "↑ 1240/min", true],
          ["chart.trend-line", "↑ 980/min", true],
          ["flow.approval-form", "642/min", false],
          ["sales.order-table", "418/min", false],
          ["weather.today-card", "312/min", false],
          ["logi.tracking-card", "208/min", false],
          ["fin.recon-card", "142/min", false],
        ].map(([name, count, hot]) => (
          <button
            type="button"
            key={name as string}
            className={`v10-side-item${hot ? " hot" : ""}${componentQ === name ? " on" : ""}`}
            data-testid={`obs-hot-${name}`}
            aria-pressed={componentQ === name}
            onClick={() => {
              const next = componentQ === name ? null : (name as string);
              setComponentQ(next);
              flashToast(next ? `已按组件过滤 · ${next}` : "已清除组件过滤");
            }}
          >
            <span>{name}</span>
            <span className="cnt">{count}</span>
          </button>
        ))}

        <h4 style={{ marginTop: 20 }}>告警 · 24h</h4>
        <div className="v10-side-item" style={{ color: "#FF6B6B" }}><span>fin.recon-card error rate</span><span className="cnt">0.42%</span></div>
        <div className="v10-side-item" style={{ color: "#FFD57F" }}><span>P95 render latency</span><span className="cnt">184ms</span></div>
        <div className="v10-side-item" style={{ color: "#22C77E" }}><span>Gateway CPU</span><span className="cnt">42%</span></div>
        <div className="v10-side-item" style={{ color: "#22C77E" }}><span>WebSocket 断线率</span><span className="cnt">0.08%</span></div>
      </aside>

      <main className="v10-main">
        <div className="v10-main-metrics">
          <BigMetric label="今日 StreamEvent · 累计" value="18.6M" trend="↑ 22.4%" hi spark="red" />
          <BigMetric label="今日 UI 渲染卡片" value="2.4M" trend="↑ 18.9%" spark="green" />
          <BigMetric label="在线组件版本" value="1,246" trend="+ 8" />
          <BigMetric label="全站错误率 · P95" value="0.14%" trend="↓ 0.06pp" green />
        </div>

        <div className="v10-map-wrap" data-testid="observatory-heatmap">
          <h3>🌐 全国节点热力 <small>· 实时更新每 3s</small></h3>
          <div className="v10-china-map">
            <svg width="100%" height="100%" viewBox="0 0 800 400" style={{ maxWidth: 800, maxHeight: 400 }}>
              <path d="M 200,180 Q 240,140 300,130 Q 380,120 450,140 Q 520,150 580,180 Q 620,220 610,280 Q 580,320 500,340 Q 400,350 300,330 Q 220,310 190,270 Q 170,220 200,180 Z" fill="rgba(225,37,27,0.06)" stroke="rgba(225,37,27,0.30)" strokeWidth="1" strokeDasharray="4 4" />
            </svg>
            <div className="v10-dots">
              {CITIES.map(([left, top, label]) => {
                const m = cityMetrics(label);
                const active = selectedCity === label;
                return (
                  <button
                    type="button"
                    key={label}
                    className={`v10-city${active ? " on" : ""}`}
                    style={{ left, top }}
                    data-testid={`obs-node-${m.name}`}
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedCity(active ? null : label);
                      if (!active) flashToast(`节点 · ${m.name} · ${m.sessions.toLocaleString()} 会话`);
                    }}
                  >
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {selectedCity ? (
            (() => {
              const m = cityMetrics(selectedCity);
              return (
                <div className="v10-node-detail" data-testid="obs-node-detail">
                  <div className="v10-node-detail-head">
                    <b>{m.name} · 节点详情</b>
                    <button
                      type="button"
                      className="v10-node-detail-close"
                      data-testid="obs-node-detail-close"
                      aria-label="关闭节点详情"
                      onClick={() => setSelectedCity(null)}
                    >
                      ×
                    </button>
                  </div>
                  <div className="v10-node-detail-grid">
                    <div><span className="lbl">活跃会话</span><b data-testid="obs-node-sessions">{m.sessions.toLocaleString()}</b></div>
                    <div><span className="lbl">渲染中卡片</span><b>{m.cards.toLocaleString()}</b></div>
                    <div><span className="lbl">错误率</span><b>{m.errorRate}%</b></div>
                    <div><span className="lbl">P95 延迟</span><b>{m.p95}ms</b></div>
                  </div>
                </div>
              );
            })()
          ) : null}
        </div>
      </main>

      <aside className="v10-right">
        <h4>🎨 最近渲染卡片</h4>
        <div className="v10-card-preview">
          <div className="cph"><b>Metric Card</b><span className="id">sales.metric-card@1.0.3</span></div>
          <div className="lbl">销售额 · 华东大区</div>
          <div className="val">¥ 1.28M <small>↑ 18.2%</small></div>
          <svg className="spark-mini" viewBox="0 0 200 30" width="100%" preserveAspectRatio="none"><polyline fill="none" stroke="#E1251B" strokeWidth="1.5" points="0,26 30,20 60,22 90,14 120,16 150,8 180,10 200,4" /></svg>
        </div>
        <div className="v10-card-preview">
          <div className="cph"><b>Approval Form</b><span className="id">flow.approval-form@1.2.1</span></div>
          <div className="lbl">差旅报销 · 张伟</div>
          <div className="val" style={{ fontSize: 14, marginTop: 8 }}>审批中 · 2/3 已同意</div>
          <div className="v10-approval-bar"><div /></div>
        </div>
        <div className="v10-card-preview">
          <div className="cph"><b>Weather Card</b><span className="id">weather.today-card@1.0.2</span></div>
          <div className="lbl">上海 · 明天</div>
          <div className="val" style={{ fontSize: 16 }}>☀ 28°C 建议短袖</div>
        </div>

        <h4 style={{ marginTop: 16 }}>📊 Session 分布</h4>
        {[
          ["京东零售", "2,842"],
          ["京喜", "1,566"],
          ["京东超市", "1,208"],
          ["京东金融", "892"],
          ["京东物流", "742"],
          ["京东健康", "518"],
          ["京东工业", "418"],
          ["京东科技 · 其他", "235"],
        ].map(([name, count]) => (
          <div key={name} className="v10-right-list-row"><span className="name">{name}</span><span className="cnt">{count}</span></div>
        ))}
      </aside>

      <section className="v10-stream">
        <div className="v10-stream-head">
          <h4>⚡ Live StreamEvent</h4>
          <div className="tabs" data-testid="obs-filter">
            {(
              [
                ["all", "全部"],
                ["ui", "ui.*"],
                ["tool", "tool.*"],
                ["err", "error"],
              ] as const
            ).map(([key, label]) => (
              <span
                key={key}
                className={filter === key ? "on" : ""}
                onClick={() => setFilter(key)}
                role="button"
                data-testid={`obs-filter-${key}`}
              >
                {label}
              </span>
            ))}
          </div>
          <input
            type="text"
            value={sessionQ}
            onChange={(e) => setSessionQ(e.target.value)}
            placeholder="按 session 过滤…"
            data-testid="obs-filter-session"
            style={{
              marginLeft: 12,
              background: "#111",
              border: "1px solid #333",
              color: "#ddd",
              padding: "4px 8px",
              fontSize: 11,
              width: 160,
              borderRadius: 4,
            }}
          />
          {sessionQ ? (
            <button
              type="button"
              onClick={() => setSessionQ("")}
              data-testid="obs-filter-session-clear"
              style={{
                background: "transparent",
                border: "1px solid #333",
                color: "#888",
                marginLeft: 4,
                padding: "3px 6px",
                fontSize: 11,
                borderRadius: 4,
                cursor: "pointer",
              }}
            >
              清除
            </button>
          ) : null}
          {componentQ ? (
            <button
              type="button"
              onClick={() => setComponentQ(null)}
              data-testid="obs-filter-component-clear"
              title="清除组件过滤"
              style={{
                background: "rgba(225,37,27,0.14)",
                border: "1px solid rgba(225,37,27,0.5)",
                color: "#ffb4ae",
                marginLeft: 8,
                padding: "3px 8px",
                fontSize: 11,
                borderRadius: 4,
                cursor: "pointer",
              }}
            >
              组件 · {componentQ} ×
            </button>
          ) : null}
          <div style={{ marginLeft: "auto", fontSize: 11, color: "#888" }} data-testid="obs-status">
            {events.length} 条 · {connected ? "SSE 已连接" : "等待网关…"}
          </div>
        </div>
        <div className="v10-stream-list" data-testid="obs-stream-list">
          {filtered.length === 0 ? (
            <div style={{ color: "#666", padding: "12px 16px" }} data-testid="obs-empty">
              没有匹配的事件——试试在 chat-demo 发一条消息，或切换过滤器。
            </div>
          ) : null}
          {filtered.map((evt, i) => {
            const key = `${evt.seq}-${i}`;
            const expanded = expandedKey === key;
            return (
              <div key={key} data-testid={`obs-row-wrap-${evt.seq}`}>
                <button
                  type="button"
                  data-testid={`obs-row-${evt.seq}`}
                  onClick={() =>
                    setExpandedKey((prev) => (prev === key ? null : key))
                  }
                  aria-expanded={expanded}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    background: expanded ? "#161616" : "transparent",
                    border: "none",
                    color: "inherit",
                    font: "inherit",
                    padding: "6px 4px",
                    cursor: "pointer",
                  }}
                >
                  <span className="time">{evt.time}</span> ·{" "}
                  <span className="seq">seq {evt.seq}</span> ·{" "}
                  <span className={`type ${evt.typeClass}`}>{evt.type}</span> ·{" "}
                  {evt.body}
                </button>
                {expanded ? (
                  <div
                    data-testid={`obs-row-expanded-${evt.seq}`}
                    style={{
                      background: "#0d0d0d",
                      border: "1px solid #262626",
                      borderRadius: 4,
                      margin: "4px 8px 10px 8px",
                      padding: "8px 10px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <span style={{ fontSize: 11, color: "#888" }}>
                        session {evt.sessionId}
                      </span>
                      <button
                        type="button"
                        data-testid={`obs-row-copy-${evt.seq}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void copyRaw(evt.raw, evt.seq);
                        }}
                        style={{
                          marginLeft: "auto",
                          background: "#1c1c1c",
                          border: "1px solid #333",
                          color: "#ddd",
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 4,
                          cursor: "pointer",
                        }}
                      >
                        复制 envelope
                      </button>
                    </div>
                    <pre
                      data-testid={`obs-row-raw-${evt.seq}`}
                      style={{
                        margin: 0,
                        maxHeight: 240,
                        overflow: "auto",
                        fontSize: 11,
                        color: "#c9c9c9",
                        fontFamily:
                          'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      }}
                    >
                      {JSON.stringify(evt.raw ?? {}, null, 2)}
                    </pre>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        {toast ? (
          <div
            data-testid="obs-toast"
            style={{
              position: "fixed",
              bottom: 24,
              left: "50%",
              transform: "translateX(-50%)",
              background: "#181818",
              border: "1px solid #333",
              color: "#e4e4e4",
              padding: "8px 14px",
              borderRadius: 6,
              fontSize: 12,
              zIndex: 40,
              boxShadow: "0 6px 20px rgba(0,0,0,0.4)",
            }}
          >
            {toast}
          </div>
        ) : null}
      </section>
    </div>
  );
}
