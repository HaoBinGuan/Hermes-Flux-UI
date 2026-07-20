import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import App, { createStudioSession, defaultsFor, demoEventFor } from '../src/App.js';
import { EVENT_KIND } from '@hermes-flux/protocol';

afterEach(() => cleanup());

describe('defaultsFor', () => {
  it('returns sensible metric defaults', () => {
    const d = defaultsFor('sales.metric-card');
    expect(d).toMatchObject({ title: '销售额', value: '¥ 1.28M', delta: 18.2 });
  });

  it('returns prototype monthly trend points', () => {
    const d = defaultsFor('sales.trend-chart') as { title: string; points: unknown[] };
    expect(d.title).toBe('30 日销售趋势');
    expect(d.points).toHaveLength(13);
  });

  it('returns prototype top store rows', () => {
    const d = defaultsFor('sales.order-list') as { orders: unknown[] };
    expect(d.orders).toHaveLength(5);
  });

  it('returns empty for unknown ref', () => {
    expect(defaultsFor('nope.thing')).toEqual({});
  });
});

describe('demoEventFor', () => {
  it('builds UiStart with monotonic seq and iso ts', () => {
    const a = demoEventFor('sales.metric-card', 'c1');
    const b = demoEventFor('sales.metric-card', 'c2');
    expect(a.kind).toBe(EVENT_KIND.UiStart);
    expect((b as { seq: number }).seq).toBeGreaterThan((a as { seq: number }).seq);
    expect(new Date((a as { ts: string }).ts).toString()).not.toBe('Invalid Date');
  });
});

describe('createStudioSession', () => {
  it('registers all sales components', () => {
    const s = createStudioSession();
    expect(s.components.get('sales.metric-card')).toBeTruthy();
    expect(s.components.get('sales.trend-chart')).toBeTruthy();
    expect(s.components.get('sales.order-list')).toBeTruthy();
  });
});

describe('<App />', () => {
  it('renders shell with brand', () => {
    render(<App />);
    expect(screen.getByText(/FluxUI Studio/)).toBeTruthy();
    expect(screen.getByTestId('canvas')).toBeTruthy();
  });

  it('renders the prototype studio chrome and registry toolbar actions', () => {
    render(<App />);
    expect(screen.getAllByText('华东大区 · 月度复盘卡').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('数据绑定')).toBeTruthy();
    expect(screen.getByText('校验')).toBeTruthy();
    expect(screen.getByText('提交审核')).toBeTruthy();
  });

  it('shows the prototype component catalog groups', () => {
    render(<App />);
    expect(screen.getByText('大纲')).toBeTruthy();
    expect(screen.getByText('Metric Card')).toBeTruthy();
    expect(screen.getByText('Pie Chart')).toBeTruthy();
    expect(screen.getByText('Heatmap')).toBeTruthy();
    expect(screen.getByText('Order Table')).toBeTruthy();
  });

  it('clicking a component adds a card and logs an event', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '事件' }));
    });
    const log = screen.getByTestId('event-log').textContent ?? '';
    expect(log).toContain('ui.start');
  });

  it('clear button empties the tree and log', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('btn-clear'));
      fireEvent.click(screen.getByRole('tab', { name: '事件' }));
    });
    expect(screen.getByTestId('event-log').textContent).toContain('尚无事件');
  });

  it('refresh Inspector updates tree-json', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.trend-chart'));
      fireEvent.click(screen.getByTestId('btn-refresh'));
      fireEvent.click(screen.getByRole('tab', { name: '布局' }));
    });
    const val = (screen.getByTestId('tree-json') as HTMLTextAreaElement).value;
    expect(val).toContain('sales.trend-chart');
  });

  it('spawning multiple components adds multiple cards', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('comp-sales.order-list'));
      fireEvent.click(screen.getByTestId('comp-sales.trend-chart'));
      fireEvent.click(screen.getByRole('tab', { name: '事件' }));
    });
    const log = screen.getByTestId('event-log').textContent ?? '';
    // 3 events in log
    expect((log.match(/ui\.start/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('renders a prototype pie placeholder beside the trend chart', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('comp-sales.trend-chart'));
      fireEvent.click(screen.getByTestId('comp-sales.order-list'));
    });
    expect(screen.getByText('品类占比')).toBeTruthy();
    expect(screen.getByText('chart.pie @^1.4.2')).toBeTruthy();
  });

  it('renders the prototype order table columns from sales data', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.order-list'));
    });
    expect(screen.getByText('Top 5 增量门店')).toBeTruthy();
    expect(screen.getByText('同比')).toBeTruthy();
    expect(screen.getByText('客单价')).toBeTruthy();
  });

  it('renders metric cards with prototype mini sparklines', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    expect(screen.getByTestId('metric-sparkline')).toBeTruthy();
  });

  it('renders selected component form from manifest builderConfig', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    expect(screen.getByTestId('manifest-field-title')).toBeTruthy();
    expect(screen.getByTestId('manifest-field-delta')).toBeTruthy();
  });

  it('shows manifest permissions and layout constraints in inspector tabs', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '数据绑定' }));
    });
    expect(screen.getByText('runtime.query:sales.summary')).toBeTruthy();
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: '布局' }));
    });
    expect(screen.getByText(/minW: 2/)).toBeTruthy();
  });
});

describe('<App /> · Phase 1 additions', () => {
  it('undo/redo restore the canvas after spawn', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    expect(document.querySelectorAll('.flux-metric-card').length).toBeGreaterThan(0);
    act(() => {
      fireEvent.click(screen.getByTestId('btn-undo'));
    });
    expect(document.querySelectorAll('.flux-metric-card').length).toBe(0);
    act(() => {
      fireEvent.click(screen.getByTestId('btn-redo'));
    });
    expect(document.querySelectorAll('.flux-metric-card').length).toBeGreaterThan(0);
  });

  it('exports the current canvas as a PageSchema DSL', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const editor = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    const parsed = JSON.parse(editor.value) as {
      version: number;
      layout: string;
      nodes: Array<{ component: string; versionRange: string; actions: unknown[] }>;
    };
    expect(parsed.version).toBe(1);
    expect(parsed.layout).toBe('grid');
    expect(parsed.nodes[0]?.component).toBe('sales.metric-card');
    expect(parsed.nodes[0]?.actions).toEqual([
      { id: 'drilldown', type: 'agent.event', label: '查看明细' },
    ]);
  });

  it('STU-32 · drag mode reorders canvas cards and threads the new order into export', () => {
    render(<App />);
    // Add two distinct cards: metric-card (first) then order-list (second).
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('comp-sales.order-list'));
    });
    const blocksBefore = Array.from(
      document.querySelectorAll('[data-testid^="canvas-block-"]'),
    ).map((el) => el.getAttribute('data-testid'));
    expect(blocksBefore).toHaveLength(2);
    const firstId = blocksBefore[0]!.replace('canvas-block-', '');
    const secondId = blocksBefore[1]!.replace('canvas-block-', '');

    // Enter drag mode → blocks become draggable.
    act(() => {
      fireEvent.click(screen.getByTestId('tool-drag'));
    });
    const source = screen.getByTestId(`canvas-block-${firstId}`);
    const target = screen.getByTestId(`canvas-block-${secondId}`);
    expect(source.getAttribute('draggable')).toBe('true');

    // Drag the first card onto the second → order should swap.
    // jsdom has no DataTransfer store, so we exercise the state-based fallback.
    // Split into separate act() calls so the dragCardId state flushes before
    // the drop handler reads it.
    act(() => {
      fireEvent.dragStart(source);
    });
    act(() => {
      fireEvent.dragOver(target);
      fireEvent.drop(target);
    });
    const blocksAfter = Array.from(
      document.querySelectorAll('[data-testid^="canvas-block-"]'),
    ).map((el) => el.getAttribute('data-testid')?.replace('canvas-block-', ''));
    expect(blocksAfter).toEqual([secondId, firstId]);

    // Export reflects the reordered sequence: order-list now precedes metric-card.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const editor = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    const parsed = JSON.parse(editor.value) as {
      nodes: Array<{ component: string }>;
    };
    expect(parsed.nodes.map((n) => n.component)).toEqual([
      'sales.order-list',
      'sales.metric-card',
    ]);
  });

  it('STU-08 · event bindings (onClick / onExport) thread into exported actions', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    });
    // Defaults: metric-card onClick = drilldown, onExport unbound.
    const onClick = screen.getByTestId('event-onClick') as HTMLSelectElement;
    const onExport = screen.getByTestId('event-onExport') as HTMLSelectElement;
    expect(onClick.value).toBe('drilldown');
    expect(onExport.value).toBe('');

    // Bind onExport → export, and change onClick → refresh.
    act(() => {
      fireEvent.change(onExport, { target: { value: 'export' } });
      fireEvent.change(screen.getByTestId('event-onClick'), { target: { value: 'refresh' } });
    });
    expect((screen.getByTestId('event-onClick') as HTMLSelectElement).value).toBe('refresh');
    expect((screen.getByTestId('event-onExport') as HTMLSelectElement).value).toBe('export');

    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const parsed = JSON.parse(
      (screen.getByTestId('export-editor') as HTMLTextAreaElement).value,
    ) as { nodes: Array<{ actions: Array<{ id: string; type: string; label: string }> }> };
    expect(parsed.nodes[0]?.actions).toEqual([
      { id: 'refresh', type: 'agent.event', label: '刷新数据' },
      { id: 'export', type: 'agent.event', label: '导出报表' },
    ]);

    // Clearing onClick → unbound removes it from the exported actions.
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: '属性' }));
      fireEvent.change(screen.getByTestId('event-onClick'), { target: { value: '' } });
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const parsed2 = JSON.parse(
      (screen.getByTestId('export-editor') as HTMLTextAreaElement).value,
    ) as { nodes: Array<{ actions: Array<{ id: string }> }> };
    expect(parsed2.nodes[0]?.actions).toEqual([
      { id: 'export', type: 'agent.event', label: '导出报表' },
    ]);
  });

  it('clicking a catalog item (chart.pie) spawns a real card on the canvas', () => {
    render(<App />);
    act(() => {
      // Pie Chart is a real registered catalog component now.
      fireEvent.click(screen.getByText('Pie Chart').closest('.comp-item') as HTMLElement);
    });
    // Canvas gets a real card with chart.pie source label.
    expect(screen.getAllByText(/chart\.pie/).length).toBeGreaterThan(0);
    // No "未注册" toast should ever appear for now-registered catalog items.
    expect(screen.queryByTestId('studio-toast')).toBeNull();
  });

  it('layout inputs edit x/y/w/h and thread into the exported PageSchema', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    const w = screen.getByTestId('layout-w') as HTMLInputElement;
    const h = screen.getByTestId('layout-h') as HTMLInputElement;
    const x = screen.getByTestId('layout-x') as HTMLInputElement;
    expect(w.value).toBe('4');
    act(() => {
      fireEvent.change(w, { target: { value: '6' } });
      fireEvent.change(h, { target: { value: '5' } });
      fireEvent.change(x, { target: { value: '2' } });
    });
    expect((screen.getByTestId('layout-w') as HTMLInputElement).value).toBe('6');
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const editor = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    const parsed = JSON.parse(editor.value) as {
      nodes: Array<{ layout?: { x?: number; y?: number; w?: number; h?: number } }>;
    };
    const first = parsed.nodes[0]?.layout ?? {};
    expect(first.w).toBe(6);
    expect(first.h).toBe(5);
    expect(first.x).toBe(2);
  });

  it('STU-07 · resizable toggle locks w/h inputs and threads into exported layout', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    const toggle = screen.getByTestId('toggle-resizable');
    // Default: resizable on, w/h editable.
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByTestId('layout-w') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByTestId('layout-h') as HTMLInputElement).disabled).toBe(false);

    // Turn it off → w/h inputs lock.
    act(() => {
      fireEvent.click(toggle);
    });
    expect(screen.getByTestId('toggle-resizable').getAttribute('aria-pressed')).toBe('false');
    expect((screen.getByTestId('layout-w') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('layout-h') as HTMLInputElement).disabled).toBe(true);

    // Export carries resizable: false on the node layout.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const parsed = JSON.parse(
      (screen.getByTestId('export-editor') as HTMLTextAreaElement).value,
    ) as { nodes: Array<{ layout?: { resizable?: boolean } }> };
    expect(parsed.nodes[0]?.layout?.resizable).toBe(false);

    // Toggle back on → unlocks + export flips to true.
    act(() => {
      fireEvent.click(screen.getByTestId('toggle-resizable'));
    });
    expect((screen.getByTestId('layout-w') as HTMLInputElement).disabled).toBe(false);
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const parsed2 = JSON.parse(
      (screen.getByTestId('export-editor') as HTMLTextAreaElement).value,
    ) as { nodes: Array<{ layout?: { resizable?: boolean } }> };
    expect(parsed2.nodes[0]?.layout?.resizable).toBe(true);
  });

  it('tool-select / tool-drag flip the canvas mode and surface a toast', () => {
    render(<App />);
    // Default mode: select. Clicking tool-drag activates drag.
    act(() => {
      fireEvent.click(screen.getByTestId('tool-drag'));
    });
    expect(screen.getByTestId('tool-drag').className).toMatch(/on/);
    expect(screen.getByTestId('tool-select').className).not.toMatch(/on/);
    // Flip back.
    act(() => {
      fireEvent.click(screen.getByTestId('tool-select'));
    });
    expect(screen.getByTestId('tool-select').className).toMatch(/on/);
  });

  it('tool-align opens the menu and left-align rewrites layout x to 0', () => {
    render(<App />);
    // Spawn two metric cards, edit the second card's x so we can verify it snaps back.
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    // Push the just-added card to x=4 via layout input.
    act(() => {
      fireEvent.change(screen.getByTestId('layout-x'), { target: { value: '4' } });
    });
    // Open the align menu, click "左对齐".
    act(() => {
      fireEvent.click(screen.getByTestId('tool-align'));
    });
    expect(screen.getByTestId('align-menu')).toBeTruthy();
    act(() => {
      fireEvent.click(screen.getByTestId('align-left'));
    });
    // Export and inspect layout.x — should be 0 now.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const parsed = JSON.parse(
      (screen.getByTestId('export-editor') as HTMLTextAreaElement).value,
    ) as { nodes: Array<{ layout?: { x?: number } }> };
    expect(parsed.nodes[0]?.layout?.x).toBe(0);
  });

  it('tool-bind switches the inspector to the data-binding tab', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('comp-sales.metric-card'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('tool-bind'));
    });
    expect(screen.getByTestId('tool-bind').className).toMatch(/on/);
    // The bind tab surfaces the "数据绑定" section.
    expect(document.body.textContent).toMatch(/数据绑定|dataSource/i);
  });

  it('hydrates canvas from #template= fragment (round-trip with CLI encoding)', () => {
    const page = {
      nodes: [
        {
          id: 'tpl-metric',
          component: 'sales.metric-card',
          versionRange: '^1.0.0',
          props: { title: '模板销售额', value: '¥ 999K' },
          layout: { x: 2, y: 0, w: 6, h: 4, order: 0 },
        },
      ],
      layout: 'grid',
    };
    const json = JSON.stringify(page);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const b64 = btoa(bin).replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    window.location.hash = `#template=${b64}`;
    render(<App />);
    // Toast confirms hydration.
    expect(document.body.textContent).toMatch(/已从模板加载/);
    // Export the canvas — the hydrated node round-trips through PageSchema.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const parsed = JSON.parse(
      (screen.getByTestId('export-editor') as HTMLTextAreaElement).value,
    ) as { nodes: Array<{ id?: string; component?: string; layout?: { x?: number; w?: number } }> };
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0]?.component).toMatch(/sales\.metric-card/);
    expect(parsed.nodes[0]?.layout?.x).toBe(2);
    expect(parsed.nodes[0]?.layout?.w).toBe(6);
    // Cleanup hash so subsequent tests aren't polluted.
    window.location.hash = '';
  });

  it('STU-03 · left tabs switch between components/templates/outline panels', () => {
    render(<App />);
    // Default tab shows the catalog search.
    expect(screen.getByTestId('catalog-search')).toBeTruthy();
    // Switch to templates.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-templates'));
    });
    expect(screen.getByTestId('studio-template-list')).toBeTruthy();
    expect(screen.getByTestId('studio-template-sales-monthly')).toBeTruthy();
    expect(screen.getByTestId('studio-template-approval-inbox')).toBeTruthy();
    expect(screen.getByTestId('studio-template-blank')).toBeTruthy();
    // Switch to outline — no cards spawned yet, expect empty-state row.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-outline'));
    });
    expect(screen.getByTestId('studio-outline-list')).toBeTruthy();
    expect(screen.getByTestId('studio-outline-empty')).toBeTruthy();
  });

  it('STU-03 · applying a page template injects cards + refreshes the outline', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-templates'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('studio-template-sales-monthly'));
    });
    // Toast confirms application.
    expect(document.body.textContent).toMatch(/已应用模板 · 月度销售复盘/);
    // Switch to outline — should list the injected cards.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-outline'));
    });
    const outlineList = screen.getByTestId('studio-outline-list');
    const outlineRows = outlineList.querySelectorAll('[data-testid^="studio-outline-"]');
    // At least one row per injected card (5 refs in sales-monthly, but chart.trend-line
    //   maps to sales.trend-chart via CATALOG_REF_MAP; all 5 should register).
    expect(outlineRows.length).toBeGreaterThanOrEqual(4);
  });

  it('STU-03 · applying the blank template clears the canvas', () => {
    render(<App />);
    // First apply a real template to have some cards.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-templates'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('studio-template-sales-monthly'));
    });
    // Then apply blank.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-template-blank'));
    });
    // Outline should be empty.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-outline'));
    });
    expect(screen.getByTestId('studio-outline-empty')).toBeTruthy();
  });

  it('STU-03 · outline row selects the card on the canvas', () => {
    render(<App />);
    // Spawn one card first via the templates tab.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-templates'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('studio-template-approval-inbox'));
    });
    // Open outline and click the first row.
    act(() => {
      fireEvent.click(screen.getByTestId('studio-left-tab-outline'));
    });
    const firstRow = document.querySelector('[data-testid^="studio-outline-c"]') as HTMLElement | null;
    expect(firstRow).not.toBeNull();
    act(() => {
      fireEvent.click(firstRow!);
    });
    // Selection updates the outline row class.
    expect(firstRow!.className).toMatch(/comp-item--selected/);
  });
});

describe('PAGE_TEMPLATES catalog', () => {
  it('exposes at least one non-blank template', async () => {
    const mod = (await import('../src/App.js')) as unknown as {
      PAGE_TEMPLATES: Array<{ id: string; title: string; refs: string[] }>;
    };
    const nonBlank = mod.PAGE_TEMPLATES.filter((t) => t.refs.length > 0);
    expect(nonBlank.length).toBeGreaterThanOrEqual(2);
    // Every ref used by a template is non-empty and shaped like `<group>.<name>`.
    for (const t of nonBlank) {
      for (const ref of t.refs) {
        expect(ref).toMatch(/^[a-z]+\.[a-z\-]+/);
      }
    }
  });
});

describe('STU-04 · keyboard shortcuts + per-card delete', () => {
  it('btn-delete-selected is disabled with no selection and enabled after selecting a card', () => {
    render(<App />);
    const btn = screen.getByTestId('btn-delete-selected') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    // Apply a template to have cards.
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-templates')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-template-sales-monthly')); });
    // Applying template auto-selects the first card.
    expect((screen.getByTestId('btn-delete-selected') as HTMLButtonElement).disabled).toBe(false);
  });

  it('btn-delete-selected removes exactly one card', () => {
    render(<App />);
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-templates')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-template-sales-monthly')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-outline')); });
    const before = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    expect(before).toBeGreaterThan(0);
    act(() => { fireEvent.click(screen.getByTestId('btn-delete-selected')); });
    const after = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    expect(after).toBe(before - 1);
  });

  it('Delete key removes the selected card', () => {
    render(<App />);
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-templates')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-template-sales-monthly')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-outline')); });
    const before = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    act(() => { fireEvent.keyDown(window, { key: 'Delete' }); });
    const after = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    expect(after).toBe(before - 1);
  });

  it('Delete key on an input target does not delete a card', () => {
    render(<App />);
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-templates')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-template-sales-monthly')); });
    // Focus the catalog-search input.
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-components')); });
    const input = screen.getByTestId('catalog-search') as HTMLInputElement;
    input.focus();
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-outline')); });
    const before = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    act(() => { fireEvent.keyDown(input, { key: 'Delete' }); });
    const after = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    expect(after).toBe(before);
  });

  it('Cmd+Z + Cmd+Shift+Z drive undo/redo', () => {
    render(<App />);
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-templates')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-template-sales-monthly')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-outline')); });
    const initial = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    // Delete one card to create a history step.
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-components')); });
    act(() => { fireEvent.click(screen.getByTestId('studio-left-tab-outline')); });
    act(() => { fireEvent.click(screen.getByTestId('btn-delete-selected')); });
    // No selection anymore → Delete no-ops. But Undo brings the card back.
    act(() => { fireEvent.keyDown(window, { key: 'z', metaKey: true }); });
    const afterUndo = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    expect(afterUndo).toBe(initial);
    // Redo.
    act(() => { fireEvent.keyDown(window, { key: 'z', metaKey: true, shiftKey: true }); });
    const afterRedo = document.querySelectorAll('[data-testid^="studio-outline-c"]').length;
    expect(afterRedo).toBe(initial - 1);
  });
});
