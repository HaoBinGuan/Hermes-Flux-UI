// @vitest-environment jsdom
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.js";
import { vi } from "vitest";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function renderApp(path = "/devcenter") {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <MemoryRouter initialEntries={[path]} future={{ v7_relativeSplatPath: true, v7_startTransition: true }}>
        <App />
      </MemoryRouter>,
    );
  });
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllGlobals();
});

describe("<App />", () => {
  it("renders the devcenter overview with the trend chart before the component table", () => {
    renderApp();

    const trendPanel = document.querySelector<HTMLElement>('[data-testid="devcenter-usage-trend"]');
    const componentPanel = document.querySelector<HTMLElement>('[data-testid="devcenter-components"]');
    expect(trendPanel).toBeTruthy();
    expect(componentPanel).toBeTruthy();
    if (!trendPanel || !componentPanel) return;
    expect(trendPanel.compareDocumentPosition(componentPanel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trendPanel.textContent).toContain("组件调用趋势");
    expect(componentPanel.textContent).toContain("我的组件（14）");
  });

  it("renders prototype sparkline charts in each KPI card", () => {
    renderApp();

    expect(document.querySelectorAll(".v05-kpi .v05-spark")).toHaveLength(4);
  });

  it("renders the observatory heat map instead of the session table", () => {
    renderApp("/observatory");

    const mapPanel = document.querySelector<HTMLElement>('[data-testid="observatory-heatmap"]');
    expect(mapPanel).toBeTruthy();
    expect(mapPanel?.textContent).toContain("全国节点热力");
    expect(document.querySelector(".v10-session-table")).toBeNull();
  });

  it("renders prototype observatory card previews", () => {
    renderApp("/observatory");

    expect(document.body.textContent).toContain("Approval Form");
    expect(document.body.textContent).toContain("Weather Card");
    expect(document.body.textContent).toContain("¥ 1.28M");
  });

  it("observatory heat-map nodes are clickable and open a per-node detail panel", () => {
    renderApp("/observatory");

    const nodes = document.querySelectorAll('[data-testid^="obs-node-"]');
    // 10 city nodes, none of which are the detail panel yet.
    expect(nodes.length).toBeGreaterThanOrEqual(10);
    expect(document.querySelector('[data-testid="obs-node-detail"]')).toBeNull();

    const shanghai = document.querySelector<HTMLButtonElement>('[data-testid="obs-node-上海"]');
    expect(shanghai).toBeTruthy();
    act(() => {
      shanghai!.click();
    });
    const detail = document.querySelector('[data-testid="obs-node-detail"]');
    expect(detail).toBeTruthy();
    expect(detail?.textContent).toContain("上海 · 节点详情");
    expect(document.querySelector('[data-testid="obs-node-sessions"]')?.textContent).toBe("1,842");
    expect(shanghai!.getAttribute("aria-pressed")).toBe("true");

    // Close via the × button.
    const close = document.querySelector<HTMLButtonElement>('[data-testid="obs-node-detail-close"]');
    act(() => {
      close!.click();
    });
    expect(document.querySelector('[data-testid="obs-node-detail"]')).toBeNull();

    // Clicking the same node twice toggles the panel off.
    act(() => {
      shanghai!.click();
    });
    expect(document.querySelector('[data-testid="obs-node-detail"]')).toBeTruthy();
    act(() => {
      document.querySelector<HTMLButtonElement>('[data-testid="obs-node-上海"]')!.click();
    });
    expect(document.querySelector('[data-testid="obs-node-detail"]')).toBeNull();
  });

  it("OBS-03 · observatory hot-component items filter the live stream and can be cleared", () => {
    renderApp("/observatory");

    const hot = document.querySelector<HTMLButtonElement>(
      '[data-testid="obs-hot-sales.metric-card"]',
    );
    expect(hot).toBeTruthy();
    expect(hot!.getAttribute("aria-pressed")).toBe("false");
    expect(
      document.querySelector('[data-testid="obs-filter-component-clear"]'),
    ).toBeNull();

    act(() => {
      hot!.click();
    });
    expect(hot!.getAttribute("aria-pressed")).toBe("true");
    const chip = document.querySelector<HTMLButtonElement>(
      '[data-testid="obs-filter-component-clear"]',
    );
    expect(chip).toBeTruthy();
    expect(chip!.textContent).toContain("sales.metric-card");

    // Clicking the clear chip removes the filter and resets the button.
    act(() => {
      chip!.click();
    });
    expect(
      document.querySelector('[data-testid="obs-filter-component-clear"]'),
    ).toBeNull();
    expect(
      document
        .querySelector('[data-testid="obs-hot-sales.metric-card"]')!
        .getAttribute("aria-pressed"),
    ).toBe("false");

    // Toggling the same button twice also clears it.
    act(() => {
      document
        .querySelector<HTMLButtonElement>('[data-testid="obs-hot-sales.metric-card"]')!
        .click();
    });
    expect(
      document.querySelector('[data-testid="obs-filter-component-clear"]'),
    ).toBeTruthy();
    act(() => {
      document
        .querySelector<HTMLButtonElement>('[data-testid="obs-hot-sales.metric-card"]')!
        .click();
    });
    expect(
      document.querySelector('[data-testid="obs-filter-component-clear"]'),
    ).toBeNull();
  });

  it("usage trend panel exposes 3 range pills backed by /usage/trend", async () => {
    // Stub fetch so the panel gets a deterministic body per range.
    const bodies: Record<string, unknown> = {
      '30d': { range: '30d', total: 30000, buckets: [] },
      '7d':  { range: '7d',  total:  7000, buckets: [] },
      '24h': { range: '24h', total:   240, buckets: [] },
    };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      const match = /range=(24h|7d|30d)/.exec(url);
      const key = match ? (match[1] as keyof typeof bodies) : '30d';
      return {
        ok: true,
        status: 200,
        json: async () => bodies[key],
      } as Response;
    }));
    renderApp();
    // Let the initial fetch resolve.
    await new Promise((r) => setTimeout(r, 20));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    const pills = document.querySelectorAll<HTMLButtonElement>('[data-testid^="usage-range-"]');
    expect(pills).toHaveLength(3);
    const total = document.querySelector('[data-testid="usage-trend-total"]');
    expect(total?.textContent).toContain('30');
    // Click "24h" pill
    const pill24 = document.querySelector<HTMLButtonElement>('[data-testid="usage-range-24h"]');
    await act(async () => {
      pill24?.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    // Pill has "on" class now.
    expect(pill24?.className).toContain('on');
  });

  it("usage trend data points reveal a per-bucket tooltip on click and toggle off", async () => {
    // ADM-35 · the trend line used to be a look-but-can't-touch chart; each
    // bucket now has an interactive point that surfaces exact numbers.
    const buckets = [
      {
        label: '2026-07-01',
        startedAt: 1,
        total: 500,
        counts: { render: 300, publish: 40, override: 10, conversation: 120, 'agent-event': 30 },
      },
      {
        label: '2026-07-02',
        startedAt: 2,
        total: 820,
        counts: { render: 600, publish: 20, override: 0, conversation: 150, 'agent-event': 50 },
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ range: '30d', total: 1320, buckets }),
      } as Response)),
    );
    renderApp();
    await new Promise((r) => setTimeout(r, 20));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    const points = document.querySelectorAll('[data-testid^="usage-trend-point-"]');
    expect(points).toHaveLength(2);
    // No tooltip until a point is activated.
    expect(document.querySelector('[data-testid="usage-trend-tooltip"]')).toBeNull();

    const pt1 = document.querySelector<SVGCircleElement>('[data-testid="usage-trend-point-1"]')!;
    await act(async () => {
      pt1.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    const tooltip = document.querySelector('[data-testid="usage-trend-tooltip"]');
    expect(tooltip).toBeTruthy();
    expect(tooltip?.textContent).toContain('2026-07-02');
    expect(document.querySelector('[data-testid="usage-trend-tooltip-total"]')?.textContent).toContain('820');
    // Per-kind breakdown drops zero-count kinds (override was 0).
    expect(tooltip?.textContent).toContain('渲染 · 600');
    expect(tooltip?.textContent).not.toContain('Override');

    // Clicking the same point again toggles the tooltip off.
    await act(async () => {
      pt1.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(document.querySelector('[data-testid="usage-trend-tooltip"]')).toBeNull();
  });

  it("usage trend shows an offline empty state with a working retry when the gateway is unreachable", async () => {
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        return { ok: false, status: 426, json: async () => ({}) } as Response;
      }),
    );
    renderApp();
    await new Promise((r) => setTimeout(r, 20));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    const empty = document.querySelector('[data-testid="usage-trend-empty"]');
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain('无法连接调用趋势服务');
    const err = document.querySelector('[data-testid="usage-trend-error"]');
    expect(err?.textContent).toContain('HTTP 426');

    const before = calls;
    const retry = document.querySelector<HTMLButtonElement>('[data-testid="usage-trend-retry"]');
    expect(retry).toBeTruthy();
    await act(async () => {
      retry?.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    // Retry triggers a fresh fetch.
    expect(calls).toBeGreaterThan(before);
  });

  it("errors pane filter narrows rows to the selected severity and ack marks a row as confirmed", async () => {
    renderApp();
    // Navigate to errors pane via the SideNav.
    const nav = [...document.querySelectorAll('.hf-side-nav-item')].find((n) => n.textContent?.includes('错误监控')) as HTMLElement | undefined;
    expect(nav).toBeTruthy();
    await act(async () => { nav!.click(); await new Promise((r) => setTimeout(r, 0)); });

    const list = document.querySelector('[data-testid="errors-list"]');
    expect(list).toBeTruthy();
    // All filter starts active, 4 rows.
    const allCount = document.querySelectorAll('[data-testid^="errors-row-"]').length;
    expect(allCount).toBe(4);

    // Click "严重" filter → only critical rows remain.
    const critical = document.querySelector<HTMLButtonElement>('[data-testid="errors-filter-critical"]');
    await act(async () => { critical?.click(); await new Promise((r) => setTimeout(r, 0)); });
    const criticalRows = document.querySelectorAll('[data-testid^="errors-row-"]').length;
    expect(criticalRows).toBe(1);

    // Ack the visible row.
    const ackBtn = document.querySelector<HTMLButtonElement>('[data-testid="errors-ack-err_1"]');
    await act(async () => { ackBtn?.click(); await new Promise((r) => setTimeout(r, 0)); });
    const ackedBtn = document.querySelector<HTMLButtonElement>('[data-testid="errors-ack-err_1"]');
    expect(ackedBtn?.disabled).toBe(true);
    expect(ackedBtn?.textContent).toContain('已确认');
  });

  it("feedback pane sends a reply and marks the item as resolved", async () => {
    renderApp();
    const nav = [...document.querySelectorAll('.hf-side-nav-item')].find((n) => n.textContent?.includes('用户反馈')) as HTMLElement | undefined;
    await act(async () => { nav!.click(); await new Promise((r) => setTimeout(r, 0)); });

    // fb_1 starts open
    const input = document.querySelector<HTMLInputElement>('[data-testid="feedback-input-fb_1"]');
    expect(input).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input!, '已排期，下周发布');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    const send = document.querySelector<HTMLButtonElement>('[data-testid="feedback-send-fb_1"]');
    await act(async () => { send?.click(); await new Promise((r) => setTimeout(r, 0)); });

    const reply = document.querySelector('[data-testid="feedback-reply-fb_1"]');
    expect(reply?.textContent).toContain('已排期，下周发布');
    // Reopen restores open state.
    const reopen = document.querySelector<HTMLButtonElement>('[data-testid="feedback-reopen-fb_1"]');
    expect(reopen).toBeTruthy();
    await act(async () => { reopen?.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector('[data-testid="feedback-reply-fb_1"]')).toBeNull();
  });

  it("stats pane sort switches the top row by the selected metric", async () => {
    renderApp();
    const nav = [...document.querySelectorAll('.hf-side-nav-item')].find((n) => n.textContent?.includes('调用统计')) as HTMLElement | undefined;
    await act(async () => { nav!.click(); await new Promise((r) => setTimeout(r, 0)); });

    const label = () => document.querySelector('[data-testid="stats-sort-label"]')?.textContent ?? '';
    expect(label()).toContain('按调用量');
    // Switch to P95 latency sort → sales.order-list ("312ms") should be first row.
    const p95 = document.querySelector<HTMLButtonElement>('[data-testid="stats-sort-p95"]');
    await act(async () => { p95?.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(label()).toContain('P95');
    const firstRow = document.querySelector('.hf-table tbody tr b');
    expect(firstRow?.textContent).toBe('sales.order-list');
  });

  it("ADM-05 · external quick-action opens a new tab and shows a toast with the URL", async () => {
    const opens: string[] = [];
    const originalOpen = window.open;
    // window.open(..., 'noopener') always returns null per WHATWG, so
    // returning null here mirrors real browser behaviour.
    window.open = ((url?: string) => {
      if (typeof url === 'string') opens.push(url);
      return null;
    }) as typeof window.open;
    Object.assign(navigator, { clipboard: { writeText: async () => {} } });
    try {
      renderApp();
      const quick = document.querySelector<HTMLElement>('[data-testid="quick-new-component"]');
      expect(quick).toBeTruthy();
      await act(async () => {
        quick!.click();
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(opens.length).toBe(1);
      const toast = document.querySelector('[data-testid="devcenter-toast"]');
      expect(toast?.textContent).toMatch(/已在新标签打开/);
      // URL is included in the toast so the user has a fallback if
      // the browser blocked the popup.
      expect(toast?.textContent).toMatch(/已复制链接/);
    } finally {
      window.open = originalOpen;
    }
  });

  it("ADM-05 · same-page anchor quick-action (submit review) uses onClick side effect and does not open a new tab", async () => {
    const opens: string[] = [];
    const originalOpen = window.open;
    window.open = ((url?: string) => {
      if (typeof url === 'string') opens.push(url);
      return null;
    }) as typeof window.open;
    try {
      renderApp();
      const quick = document.querySelector<HTMLElement>('[data-testid="quick-submit-review"]');
      await act(async () => {
        quick!.click();
        await new Promise((r) => setTimeout(r, 0));
      });
      // Hash-anchor click routes via onClick (scrollIntoView) only —
      // no external tab is opened.
      expect(opens.length).toBe(0);
    } finally {
      window.open = originalOpen;
    }
  });

  it("ADM-06 · Observatory row click reveals raw envelope pre + copy triggers clipboard + toast", async () => {
    // Stub EventSource so we can push a couple of fake SSE messages before
    // asserting on the resulting rows.
    const listeners: Record<string, Array<(ev: MessageEvent) => void>> = {};
    class FakeES {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      addEventListener(name: string, fn: (ev: MessageEvent) => void) {
        (listeners[name] ||= []).push(fn);
      }
      close() {}
      constructor(_url: string) {
        // Fire "hello" + two data frames on the next tick so React's
        // effect has time to attach onmessage.
        setTimeout(() => {
          (listeners['hello'] ?? []).forEach((fn) => fn(new MessageEvent('hello')));
          const send = (data: unknown) => this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) }));
          send({ sessionId: 'sess_test_aaaa', event: { kind: 'text.delta', seq: 1, text: 'hello world', ts: new Date().toISOString() } });
          send({ sessionId: 'sess_test_bbbb', event: { kind: 'ui.start', seq: 2, component: 'sales.metric-card', id: 'card_x', ts: new Date().toISOString() } });
        }, 0);
      }
    }
    vi.stubGlobal('EventSource', FakeES as unknown as typeof EventSource);
    const writes: string[] = [];
    Object.assign(navigator, {
      clipboard: { writeText: async (t: string) => { writes.push(t); } },
    });

    renderApp('/observatory');
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    // Two rows land, seed row was replaced/prepended.
    const row2 = document.querySelector<HTMLButtonElement>('[data-testid="obs-row-2"]');
    expect(row2).toBeTruthy();
    await act(async () => { row2!.click(); await new Promise((r) => setTimeout(r, 0)); });

    // Raw envelope <pre> appears with JSON of the event.
    const pre = document.querySelector('[data-testid="obs-row-raw-2"]');
    expect(pre?.textContent).toContain('sales.metric-card');
    expect(pre?.textContent).toContain('ui.start');

    // Copy button writes the payload.
    const copy = document.querySelector<HTMLButtonElement>('[data-testid="obs-row-copy-2"]');
    expect(copy).toBeTruthy();
    await act(async () => { copy!.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(writes.length).toBe(1);
    expect(writes[0]).toContain('sales.metric-card');

    const toast = document.querySelector('[data-testid="obs-toast"]');
    expect(toast?.textContent).toMatch(/已复制/);
  });

  it("ADM-06 · Observatory session filter narrows rows to matching sessionId prefix", async () => {
    class FakeES {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      addEventListener() {}
      close() {}
      constructor(_url: string) {
        setTimeout(() => {
          const send = (data: unknown) => this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) }));
          send({ sessionId: 'sess_alpha_1111', event: { kind: 'text.delta', seq: 10, text: 'A', ts: new Date().toISOString() } });
          send({ sessionId: 'sess_beta_2222', event: { kind: 'text.delta', seq: 11, text: 'B', ts: new Date().toISOString() } });
          send({ sessionId: 'sess_alpha_1111', event: { kind: 'ui.start', seq: 12, component: 'x', id: 'y', ts: new Date().toISOString() } });
        }, 0);
      }
    }
    vi.stubGlobal('EventSource', FakeES as unknown as typeof EventSource);

    renderApp('/observatory');
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    // Baseline: 3 sent events plus the seed placeholder row = 4 rows.
    expect(document.querySelectorAll('[data-testid^="obs-row-wrap-"]').length).toBe(4);

    // Type "alpha" into the session filter.
    const input = document.querySelector<HTMLInputElement>('[data-testid="obs-filter-session"]');
    expect(input).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input!, 'alpha');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    // Alpha matches only the two alpha sessions; seed row (sessionId
    // "gateway") and the beta row are hidden.
    expect(document.querySelectorAll('[data-testid^="obs-row-wrap-"]').length).toBe(2);

    // Clear button restores all rows.
    const clear = document.querySelector<HTMLButtonElement>('[data-testid="obs-filter-session-clear"]');
    expect(clear).toBeTruthy();
    await act(async () => { clear!.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelectorAll('[data-testid^="obs-row-wrap-"]').length).toBe(4);
  });

  it("ADM-07 · plugins pane install / disable / uninstall cycle updates state and toast", async () => {
    // Start with a clean localStorage so the seeded initial state applies.
    window.localStorage.removeItem('flux-plugin-states');
    renderApp();
    const nav = [...document.querySelectorAll('.hf-side-nav-item')].find((n) =>
      n.textContent?.includes('我的插件'),
    ) as HTMLElement | undefined;
    expect(nav).toBeTruthy();
    await act(async () => { nav!.click(); await new Promise((r) => setTimeout(r, 0)); });

    // Seed: sales-insight-plugin = enabled, logi-tracking = not installed.
    const install = document.querySelector<HTMLButtonElement>('[data-testid="plugin-install-logi-tracking"]');
    expect(install).toBeTruthy();

    // Install logi-tracking → toggle button appears.
    await act(async () => { install!.click(); await new Promise((r) => setTimeout(r, 0)); });
    const toggle = document.querySelector<HTMLButtonElement>('[data-testid="plugin-toggle-logi-tracking"]');
    expect(toggle).toBeTruthy();
    expect(toggle?.textContent).toContain('停用');
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    const toast1 = document.querySelector('[data-testid="plugins-toast"]');
    expect(toast1?.textContent).toMatch(/已安装并启用/);

    // Disable it.
    await act(async () => { toggle!.click(); await new Promise((r) => setTimeout(r, 0)); });
    const toggle2 = document.querySelector<HTMLButtonElement>('[data-testid="plugin-toggle-logi-tracking"]');
    expect(toggle2?.textContent).toContain('启用');
    expect(toggle2?.getAttribute('aria-pressed')).toBe('false');

    // Uninstall.
    const uninstall = document.querySelector<HTMLButtonElement>('[data-testid="plugin-uninstall-logi-tracking"]');
    await act(async () => { uninstall!.click(); await new Promise((r) => setTimeout(r, 0)); });
    const reinstall = document.querySelector<HTMLButtonElement>('[data-testid="plugin-install-logi-tracking"]');
    expect(reinstall).toBeTruthy();
  });

  it("ADM-08 · dev override pane toggle switches enabled state and reflects StatusBadge", async () => {
    // Clean slate: rely on seeded ov_1 entry.
    window.localStorage.removeItem('flux-dev-overrides');
    renderApp();
    const nav = [...document.querySelectorAll('.hf-side-nav-item')].find((n) =>
      n.textContent?.includes('Dev Override'),
    ) as HTMLElement | undefined;
    expect(nav).toBeTruthy();
    await act(async () => { nav!.click(); await new Promise((r) => setTimeout(r, 0)); });

    const toggle = document.querySelector<HTMLButtonElement>('[data-testid="override-toggle-ov_1"]');
    expect(toggle).toBeTruthy();
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    expect(toggle?.textContent).toContain('停用');

    await act(async () => { toggle!.click(); await new Promise((r) => setTimeout(r, 0)); });
    const toggle2 = document.querySelector<HTMLButtonElement>('[data-testid="override-toggle-ov_1"]');
    expect(toggle2?.getAttribute('aria-pressed')).toBe('false');
    expect(toggle2?.textContent).toContain('启用');

    // Delete removes the row.
    const del = document.querySelector<HTMLButtonElement>('[data-testid="override-delete-ov_1"]');
    await act(async () => { del!.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector('[data-testid="override-item-ov_1"]')).toBeNull();
  });

  it("ADM-09 · component table sorts by a column and row click opens a detail drawer", () => {
    renderApp("/devcenter");

    // Sort by 30-day calls: header becomes an interactive button.
    const callsSort = document.querySelector<HTMLButtonElement>('[data-testid="sort-calls"]');
    expect(callsSort).toBeTruthy();

    const rowIds = () =>
      Array.from(document.querySelectorAll('[data-testid^="comp-row-sales"],[data-testid^="comp-row-chart"],[data-testid^="comp-row-logi"],[data-testid^="comp-row-fin"],[data-testid^="comp-row-crm"]'))
        .map((el) => el.getAttribute("data-testid"))
        .filter((id) => id && !id.includes("detail"));

    const beforeOrder = rowIds();
    act(() => {
      callsSort!.click(); // asc
    });
    const ascOrder = rowIds();
    // Ascending calls puts the lowest (crm.customer-card = 2,104, the '—' row = -1) first.
    expect(ascOrder).not.toEqual(beforeOrder);
    expect(ascOrder[0]).toBe("comp-row-fin.recon-card"); // '—' → -1 sorts first

    act(() => {
      callsSort!.click(); // desc
    });
    const descOrder = rowIds();
    expect(descOrder[0]).toBe("comp-row-sales.metric-card"); // 128,412 highest

    // Row click opens the drilldown drawer.
    expect(document.querySelector('[data-testid="comp-row-detail"]')).toBeNull();
    const row = document.querySelector<HTMLElement>('[data-testid="comp-row-sales.metric-card"]');
    expect(row).toBeTruthy();
    act(() => {
      row!.click();
    });
    const detail = document.querySelector('[data-testid="comp-row-detail"]');
    expect(detail).toBeTruthy();
    expect(detail?.textContent).toContain("sales.metric-card@1.0.3");
    expect(
      document.querySelector('[data-testid="comp-row-detail-calls"]')?.textContent,
    ).toBe("128,412");

    // Close via ✕.
    act(() => {
      document
        .querySelector<HTMLButtonElement>('[data-testid="comp-row-detail-close"]')!
        .click();
    });
    expect(document.querySelector('[data-testid="comp-row-detail"]')).toBeNull();
  });

  it("ADM-10 · a local submission expands to reveal its card payload before review", () => {
    window.localStorage.setItem(
      "flux-biz-publish",
      JSON.stringify({
        publishedAt: "2026-07-20T01:00:00.000Z",
        title: "华东大区 · 月度销售复盘",
        page: {
          version: 1,
          layout: "dashboard",
          nodes: [
            { component: "sales.metric-card", versionRange: "^1.0.0" },
            { component: "chart.trend-line", versionRange: "^2.0.0" },
          ],
        },
      }),
    );
    try {
      renderApp("/devcenter");

      // The submission renders, but the payload is collapsed by default.
      const inspect = document.querySelector<HTMLButtonElement>(
        '[data-testid="sub-inspect-studio-biz-0"]',
      );
      expect(inspect).toBeTruthy();
      expect(inspect?.getAttribute("aria-expanded")).toBe("false");
      expect(document.querySelector('[data-testid="sub-detail-studio-biz-0"]')).toBeNull();

      // Expanding it lists the actual component nodes in the submitted DSL.
      act(() => {
        inspect!.click();
      });
      const detail = document.querySelector<HTMLElement>(
        '[data-testid="sub-detail-studio-biz-0"]',
      );
      expect(detail).toBeTruthy();
      expect(inspect?.getAttribute("aria-expanded")).toBe("true");
      expect(detail?.textContent).toContain("sales.metric-card @ ^1.0.0");
      expect(detail?.textContent).toContain("chart.trend-line @ ^2.0.0");
      expect(detail?.textContent).toContain("layout=dashboard");

      // Collapsing hides the payload again.
      act(() => {
        inspect!.click();
      });
      expect(document.querySelector('[data-testid="sub-detail-studio-biz-0"]')).toBeNull();
    } finally {
      window.localStorage.removeItem("flux-biz-publish");
    }
  });
});
