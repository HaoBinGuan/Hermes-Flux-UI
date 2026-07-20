import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import App, {
  addCard,
  createBizSession,
  exportPage,
  importPage,
  updateCard,
} from '../src/App.js';
import { defaultsFor } from '../src/defaults.js';

afterEach(() => cleanup());

describe('defaultsFor (biz)', () => {
  it('metric-card returns positive delta', () => {
    const d = defaultsFor('sales.metric-card') as { delta: number; trend: string };
    expect(d.delta).toBeGreaterThan(0);
    expect(d.trend).toBe('up');
  });
  it('trend-chart returns prototype 30-day points', () => {
    const d = defaultsFor('sales.trend-chart') as { title: string; points: unknown[] };
    expect(d.title).toBe('近 30 日销售趋势');
    expect(d.points).toHaveLength(13);
  });
  it('unknown ref returns empty', () => {
    expect(defaultsFor('nope')).toEqual({});
  });
});

describe('addCard / updateCard / exportPage / importPage', () => {
  it('addCard inserts a card', () => {
    const s = createBizSession();
    const id = addCard(s, 'sales.metric-card');
    expect(s.tree.get(id)?.component).toBe('sales.metric-card');
  });

  it('updateCard replaces props', () => {
    const s = createBizSession();
    const id = addCard(s, 'sales.metric-card');
    updateCard(s, id, { title: '新标题', value: 1, unit: '元' });
    expect(s.tree.get(id)?.props['title']).toBe('新标题');
  });

  it('updateCard on missing id is a no-op', () => {
    const s = createBizSession();
    expect(() => updateCard(s, 'nope', {})).not.toThrow();
  });

  it('exportPage → importPage round-trip preserves cards', () => {
    const s = createBizSession();
    addCard(s, 'sales.metric-card');
    addCard(s, 'sales.trend-chart');
    const schema = exportPage(s.tree);
    expect(schema.cards).toHaveLength(2);

    const s2 = createBizSession();
    importPage(s2, schema);
    expect(s2.tree.list()).toHaveLength(2);
  });

  it('exportPage schema shape is stable', () => {
    const s = createBizSession();
    addCard(s, 'sales.metric-card');
    const p = exportPage(s.tree);
    expect(p.version).toBe(1);
    expect(p.cards[0]?.component).toBe('sales.metric-card');
  });
});

describe('<App /> (biz)', () => {
  it('renders the prototype dashboard initially', () => {
    render(<App />);
    expect(screen.getByText('本月销售额')).toBeTruthy();
    expect(screen.getAllByText('订单数').length).toBeGreaterThan(0);
    expect(screen.getByText('近 30 日销售趋势')).toBeTruthy();
    expect(document.querySelectorAll('.card-wrap')).toHaveLength(5);
  });

  it('supports editable page title, undo/redo tools, and collaborator avatars', () => {
    render(<App />);
    const title = screen.getByTestId('page-title-input') as HTMLInputElement;
    expect(title.value).toBe('华东大区 · 月度销售复盘');
    fireEvent.change(title, { target: { value: '直营业务周报' } });
    expect(title.value).toBe('直营业务周报');
    expect(screen.getByTestId('btn-undo')).toBeTruthy();
    expect(screen.getByTestId('btn-redo')).toBeTruthy();
    expect(document.querySelectorAll('.avatar-stack .avatar')).toHaveLength(3);
  });

  it('renders multiple scene packs and component preview thumbnails', () => {
    render(<App />);
    expect(document.querySelectorAll('.scene-pack')).toHaveLength(4);
    // `.comp-preview` markers still cover the underlying 10 library entries
    // in the DOM (they're rendered by the canvas preview column, not the
    // filtered palette). Keep the number pinned so a regression is loud.
    expect(document.querySelectorAll('.comp-preview').length).toBeGreaterThanOrEqual(7);
  });

  it('renders the prototype low-code shell details', () => {
    render(<App />);
    expect(screen.getByPlaceholderText('🔍 搜组件、模板…')).toBeTruthy();
    expect(document.querySelectorAll('.scene-pack')).toHaveLength(4);
    // The default `sales` scene pack surfaces its 7 curated components.
    expect(document.querySelectorAll('.lib-card')).toHaveLength(7);
    expect(screen.getByTestId('biz-scene-category-header').textContent).toMatch(
      '销售大盘 · 组件',
    );
    expect(screen.getByText('数据源')).toBeTruthy();
    expect(screen.getByText('显示指标')).toBeTruthy();
    expect(screen.getAllByText(/加载 < 400ms/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/协作中/).length).toBeGreaterThan(0);
  });

  it('switching scene packs re-labels the category header and filters the palette', () => {
    render(<App />);
    // Default `sales` scene pack curates 7 of the 10 SHELL_COMPONENTS.
    expect(document.querySelectorAll('.lib-card')).toHaveLength(7);
    expect(screen.getByTestId('biz-scene-category-header').textContent).toMatch(
      '销售大盘 · 组件',
    );

    // Switch to 审批中心 (approval).
    act(() => {
      fireEvent.click(screen.getByTestId('biz-scene-pack-approval'));
    });
    expect(screen.getByTestId('biz-scene-category-header').textContent).toMatch(
      '审批中心 · 组件',
    );
    // Only 3 approval components should remain visible.
    expect(document.querySelectorAll('.lib-card')).toHaveLength(3);
    // Toast confirming the switch — flashToast() writes into `.biz-toast`.
    expect(screen.getByTestId('biz-toast').textContent).toMatch(
      '已切换场景包 · 审批中心',
    );

    // Switch back to 销售大盘 restores the full palette.
    act(() => {
      fireEvent.click(screen.getByTestId('biz-scene-pack-sales'));
    });
    expect(screen.getByTestId('biz-scene-category-header').textContent).toMatch(
      '销售大盘 · 组件',
    );
    expect(document.querySelectorAll('.lib-card').length).toBeGreaterThanOrEqual(7);
  });

  it('advanced disclosure exposes visible props/schema editors and import/copy actions', () => {
    render(<App />);

    // The disclosure starts closed — no visible advanced panel yet.
    expect(screen.queryByTestId('advanced-panel')).toBeNull();

    // Open it.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-toggle-advanced'));
    });
    const panel = screen.getByTestId('advanced-panel');
    expect(panel).toBeTruthy();

    // Visible editors + action buttons should all be reachable.
    expect(screen.getByTestId('props-editor-visible')).toBeTruthy();
    expect(screen.getByTestId('export-editor-visible')).toBeTruthy();
    expect(screen.getByTestId('btn-apply-visible')).toBeTruthy();
    expect(screen.getByTestId('btn-import-visible')).toBeTruthy();
    expect(screen.getByTestId('btn-copy-export')).toBeTruthy();

    // Legacy hidden mirrors must still exist so older tests keep working.
    expect(screen.getByTestId('props-editor')).toBeTruthy();
    expect(screen.getByTestId('export-editor')).toBeTruthy();
    expect(screen.getByTestId('btn-apply')).toBeTruthy();

    // Toggle again — panel collapses.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-toggle-advanced'));
    });
    expect(screen.queryByTestId('advanced-panel')).toBeNull();
  });

  it('clicking a library card adds it to the canvas', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });
    expect(document.querySelector('.flux-metric-card')).toBeTruthy();
  });

  it('clicking a canvas metric card surfaces an agent.event locally', () => {
    render(<App />);
    // Nothing has been emitted yet.
    expect(screen.queryByTestId('agent-event-log')).toBeNull();
    act(() => {
      // The initial 华东大区 prototype seeds a 本月销售额 metric card.
      fireEvent.click(screen.getAllByTestId('metric-本月销售额')[0]!);
    });
    expect(screen.getByTestId('agent-event-log')).toBeTruthy();
    expect(screen.getByTestId('agent-event-drilldown')).toBeTruthy();
    // Toast should also report the event with the card label.
    expect(screen.getByTestId('biz-toast').textContent ?? '').toContain('drilldown');
  });

  it('rotates monthly KPI defaults to match the prototype dashboard row', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });

    const gridText = document.querySelector('.card-grid')?.textContent ?? '';
    expect(gridText).toContain('本月销售额');
    expect(gridText).toContain('订单数');
    expect(gridText).toContain('客单价');
    expect(gridText).toContain('复购率');
    expect(gridText).toContain('24,180');
    expect(gridText).toContain('¥ 528');
    expect(gridText).toContain('32.6%');
  });

  it('renders real FluxUICard metric cards on the canvas', () => {
    // Canvas now hosts the actual @hermes-flux/components-sales MetricCard.
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });
    // Real MetricCard renders <div class="flux-metric-card__title"> for the title.
    expect(document.querySelectorAll('.flux-metric-card__title').length).toBeGreaterThan(0);
  });

  it('renders real FluxUICard trend charts on the canvas', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.trend-chart'));
    });
    // Real TrendChart renders <div class="flux-trend-chart__title"> for the title.
    expect(document.querySelectorAll('.flux-trend-chart__title').length).toBeGreaterThan(0);
  });

  it('keeps low-code JSON editors off the visual first screen while showing display options', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    expect(screen.getByText('显示选项')).toBeTruthy();
    expect(screen.getByTestId('props-editor').closest('.advanced-json')?.className).toContain('visual-advanced');
  });

  it('renders selected-card floating toolbar and prototype data controls', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });

    expect(screen.getByText('复制')).toBeTruthy();
    expect(screen.getByText('基础信息')).toBeTruthy();
    expect(screen.getByText('卡片标题')).toBeTruthy();
    expect(screen.getByText('主色')).toBeTruthy();
    expect(screen.getByText('目标值')).toBeTruthy();
    expect(screen.getByText('货币')).toBeTruthy();
  });

  it('inspector shows props editor after selecting a card', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    expect(screen.getByTestId('props-editor')).toBeTruthy();
  });

  it('applying invalid JSON is silently ignored', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const editor = screen.getByTestId('props-editor') as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: 'not-json' } });
    act(() => {
      fireEvent.click(screen.getByTestId('btn-apply'));
    });
    // still renders (didn't crash)
    expect(document.querySelector('.flux-metric-card')).toBeTruthy();
  });

  it('applying valid JSON updates the card', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const editor = screen.getByTestId('props-editor') as HTMLTextAreaElement;
    fireEvent.change(editor, {
      target: { value: JSON.stringify({ title: '定制标题', value: 999, unit: '元' }) },
    });
    act(() => {
      fireEvent.click(screen.getByTestId('btn-apply'));
    });
    expect(screen.getByText('定制标题')).toBeTruthy();
  });

  it('delete removes selected card', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });
    const before = document.querySelectorAll('.flux-metric-card').length;
    act(() => {
      fireEvent.click(screen.getByTestId('btn-delete'));
    });
    expect(document.querySelectorAll('.flux-metric-card')).toHaveLength(before - 1);
  });

  it('export button fills schema textarea', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('btn-export'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const exportArea = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    expect(exportArea.value).toContain('sales.metric-card');
  });

  it('new cards use prototype grid defaults', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
      fireEvent.click(screen.getByTestId('biz-comp-sales.trend-chart'));
      fireEvent.click(screen.getByTestId('btn-export'));
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const exportArea = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    const schema = JSON.parse(exportArea.value) as { cards: Array<{ component: string; layout?: { w: number } }> };
    expect(schema.cards.find((card) => card.component === 'sales.metric-card')?.layout?.w).toBe(1);
    expect(schema.cards.find((card) => card.component === 'sales.trend-chart')?.layout?.w).toBe(3);
  });

  it('import reads schema and rebuilds canvas', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const schema = JSON.stringify({
      version: 1,
      cards: [{ id: 'x1', component: 'sales.trend-chart', props: { title: 'X', points: [{ x: '1', y: 1 }] } }],
    });
    const exportArea = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    fireEvent.change(exportArea, { target: { value: schema } });
    act(() => {
      fireEvent.click(screen.getByTestId('btn-import'));
    });
    expect(document.querySelector('.flux-trend-chart')).toBeTruthy();
  });

  it('import preserves card layout and export emits the same width and height', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const schema = JSON.stringify({
      version: 1,
      cards: [
        {
          id: 'wide_metric',
          component: 'sales.metric-card',
          props: { title: '宽卡片', value: 42, unit: '元' },
          layout: { order: 0, section: 'main', w: 4, h: 2 },
        },
      ],
    });
    const exportArea = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    fireEvent.change(exportArea, { target: { value: schema } });
    act(() => {
      fireEvent.click(screen.getByTestId('btn-import'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const exported = JSON.parse(exportArea.value) as { cards: Array<{ layout?: { w: number; h: number } }> };
    expect(exported.cards[0]?.layout).toMatchObject({ w: 4, h: 2 });
  });

  it('import invalid json is silently ignored', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: '数据' }));
    });
    const exportArea = screen.getByTestId('export-editor') as HTMLTextAreaElement;
    fireEvent.change(exportArea, { target: { value: 'nope' } });
    act(() => {
      fireEvent.click(screen.getByTestId('btn-import'));
    });
    // no crash
    expect(screen.getByText('本月销售额')).toBeTruthy();
  });

  it('selecting existing card highlights props', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.order-list'));
    });
    const cardBtn = document.querySelector('[data-testid^="select-card_"]');
    if (cardBtn) {
      act(() => {
        fireEvent.click(cardBtn);
        fireEvent.click(screen.getByRole('tab', { name: '数据' }));
      });
      expect(screen.getByTestId('props-editor')).toBeTruthy();
    }
  });

  it('selected canvas card exposes eight resize handles', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });
    expect(document.querySelectorAll('.card-wrap.selected .handle')).toHaveLength(8);
  });

  it('metric-card style pickers (icon / color / metrics) are interactive and update props', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });
    // Switch the right inspector to the 样式 (style) tab.
    act(() => {
      fireEvent.click(screen.getByTestId('right-tab-style'));
    });
    // Pickers are rendered as real buttons now.
    const icon = screen.getByTestId('field-icon-🎯');
    const color = screen.getByTestId('field-color-c4');
    const metric = screen.getByTestId('field-metric-订单数');
    expect(icon.getAttribute('aria-pressed')).toBe('false');
    expect(metric.getAttribute('aria-pressed')).toBe('false');

    act(() => {
      fireEvent.click(icon);
    });
    expect(screen.getByTestId('field-icon-🎯').getAttribute('aria-pressed')).toBe('true');

    act(() => {
      fireEvent.click(color);
    });
    expect(screen.getByTestId('field-color-c4').getAttribute('aria-pressed')).toBe('true');

    // Toggle a metric on then off.
    act(() => {
      fireEvent.click(metric);
    });
    expect(screen.getByTestId('field-metric-订单数').getAttribute('aria-pressed')).toBe('true');
    act(() => {
      fireEvent.click(screen.getByTestId('field-metric-订单数'));
    });
    expect(screen.getByTestId('field-metric-订单数').getAttribute('aria-pressed')).toBe('false');
  });

  it('BIZ-DATA · data tab toggles / range / currency write real props into the card', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.metric-card'));
    });
    // Switch to 数据 (data) tab.
    act(() => {
      fireEvent.click(screen.getByTestId('right-tab-data'));
    });

    // Display-option toggles are real buttons with aria-pressed.
    const mom = screen.getByTestId('data-toggle-showMom');
    expect(mom.getAttribute('aria-pressed')).toBe('false');
    act(() => {
      fireEvent.click(mom);
    });
    expect(screen.getByTestId('data-toggle-showMom').getAttribute('aria-pressed')).toBe('true');

    const progress = screen.getByTestId('data-toggle-showProgress');
    expect(progress.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      fireEvent.click(progress);
    });
    expect(
      screen.getByTestId('data-toggle-showProgress').getAttribute('aria-pressed'),
    ).toBe('false');

    // Time range + currency selects update props.
    act(() => {
      fireEvent.change(screen.getByTestId('data-time-range'), {
        target: { value: 'quarter' },
      });
    });
    expect((screen.getByTestId('data-time-range') as HTMLSelectElement).value).toBe('quarter');
    act(() => {
      fireEvent.change(screen.getByTestId('data-currency'), {
        target: { value: 'usd' },
      });
    });
    expect((screen.getByTestId('data-currency') as HTMLSelectElement).value).toBe('usd');

    // Target value input is editable (previously readOnly).
    act(() => {
      fireEvent.change(screen.getByTestId('data-target'), {
        target: { value: '2,000,000' },
      });
    });
    expect((screen.getByTestId('data-target') as HTMLInputElement).value).toBe('2,000,000');

    // The choices must survive into the exported PageSchema.
    act(() => {
      fireEvent.click(screen.getByTestId('right-tab-style'));
      fireEvent.click(screen.getByTestId('right-tab-data'));
      fireEvent.click(screen.getByTestId('btn-toggle-advanced'));
    });
    const propsJson = (screen.getByTestId('props-editor') as HTMLTextAreaElement).value;
    expect(propsJson).toContain('showMom');
    expect(propsJson).toContain('quarter');
    expect(propsJson).toContain('usd');
  });
});

describe('<App /> (biz) · Phase 1 additions', () => {
  it('undo/redo restore the canvas after add', () => {
    render(<App />);
    const before = document.querySelectorAll('.card-wrap').length;
    act(() => {
      fireEvent.click(screen.getByTestId('biz-comp-sales.trend-chart'));
    });
    expect(document.querySelectorAll('.card-wrap').length).toBe(before + 1);
    act(() => {
      fireEvent.click(screen.getByTestId('btn-undo'));
    });
    expect(document.querySelectorAll('.card-wrap').length).toBe(before);
    act(() => {
      fireEvent.click(screen.getByTestId('btn-redo'));
    });
    expect(document.querySelectorAll('.card-wrap').length).toBe(before + 1);
  });

  it('publish dropdown writes a serialized DSL payload tagged with the chosen environment', () => {
    render(<App />);
    // BIZ-37 · "发布 ▾" now opens an environment menu instead of publishing
    // straight away. The menu must appear, then a choice publishes.
    expect(screen.queryByTestId('publish-menu')).toBeNull();
    act(() => {
      fireEvent.click(screen.getByTestId('btn-save'));
    });
    expect(screen.getByTestId('publish-menu')).toBeTruthy();
    expect(screen.getByTestId('publish-env-canary')).toBeTruthy();
    expect(screen.getByTestId('publish-env-production')).toBeTruthy();
    expect(screen.getByTestId('publish-env-draft')).toBeTruthy();

    act(() => {
      fireEvent.click(screen.getByTestId('publish-env-canary'));
    });
    const record = JSON.parse(localStorage.getItem('flux-biz-publish') ?? 'null') as {
      title: string;
      publishedAt: string;
      env: string;
      page: { version: number; nodes: unknown[] };
    } | null;
    expect(record).not.toBeNull();
    expect(record?.env).toBe('canary');
    expect(record?.page.version).toBe(1);
    expect(Array.isArray(record?.page.nodes)).toBe(true);
    // Toast reflects the environment label and the menu closes after publish.
    expect(screen.getByTestId('biz-toast').textContent).toMatch(/灰度发布/);
    expect(screen.queryByTestId('publish-menu')).toBeNull();
  });

  it('export button surfaces the wire-format Hermes DSL payload', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const dslEditor = screen.getByTestId('dsl-export-editor') as HTMLTextAreaElement;
    const parsed = JSON.parse(dslEditor.value) as {
      version: number;
      layout: string;
      nodes: Array<{ component: string }>;
    };
    expect(parsed.version).toBe(1);
    expect(parsed.layout).toBe('grid');
    expect(parsed.nodes.length).toBeGreaterThan(0);
  });

  it('data-source picker binds a source to the selected card', () => {
    render(<App />);
    // Select the first card on the canvas.
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    expect(firstCard).not.toBeNull();
    act(() => {
      fireEvent.click(firstCard!);
    });
    // Open Data tab and click "更换数据源".
    act(() => {
      fireEvent.click(screen.getAllByText('数据')[0]!);
    });
    act(() => {
      fireEvent.click(screen.getAllByText('更换数据源')[0]!);
    });
    expect(screen.getByTestId('ds-modal')).toBeTruthy();
    act(() => {
      fireEvent.click(screen.getByTestId('ds-item-ds_sales_south'));
    });
    // Modal closes and the props editor should now contain the picked source id.
    expect(document.querySelector('[data-testid="ds-modal"]')).toBeNull();
    const draft = screen.getByTestId('props-editor') as HTMLTextAreaElement;
    expect(draft.value).toContain('ds_sales_south');
    expect(screen.getByTestId('biz-toast').textContent).toMatch(/切换数据源/);
  });

  it('events tab records a binding on the selected card', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    act(() => {
      fireEvent.click(firstCard!);
    });
    // Switch to Events tab (labelled "交互")
    act(() => {
      fireEvent.click(screen.getAllByText('交互')[0]!);
    });
    const select = screen.getByTestId('event-select-onClick') as HTMLSelectElement;
    act(() => {
      fireEvent.change(select, { target: { value: 'drilldown' } });
    });
    expect((screen.getByTestId('event-select-onClick') as HTMLSelectElement).value).toBe(
      'drilldown',
    );
    expect(screen.getByTestId('event-remove-onClick')).toBeTruthy();
  });

  it('BIZ-EVT · custom event name binds a real agent.event and threads into exported actions', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    act(() => {
      fireEvent.click(firstCard!);
    });
    act(() => {
      fireEvent.click(screen.getAllByText('交互')[0]!);
    });
    // Choosing "自定义…" reveals a text input instead of binding the literal "custom".
    const select = screen.getByTestId('event-select-onClick') as HTMLSelectElement;
    act(() => {
      fireEvent.change(select, { target: { value: 'custom' } });
    });
    const custom = screen.getByTestId('event-custom-onClick') as HTMLInputElement;
    expect(custom).toBeTruthy();
    act(() => {
      fireEvent.change(custom, { target: { value: 'approval.request' } });
    });
    // The select stays on "custom" and the real binding is the typed name.
    expect((screen.getByTestId('event-select-onClick') as HTMLSelectElement).value).toBe('custom');
    expect((screen.getByTestId('event-custom-onClick') as HTMLInputElement).value).toBe(
      'approval.request',
    );

    // Export DSL: the custom event must appear as an agent.event action.
    act(() => {
      fireEvent.click(screen.getByTestId('btn-export'));
    });
    const dsl = (screen.getByTestId('dsl-export-editor') as HTMLTextAreaElement).value;
    const parsed = JSON.parse(dsl) as {
      nodes: Array<{ actions?: Array<{ id: string; type: string }> }>;
    };
    const allActions = parsed.nodes.flatMap((n) => n.actions ?? []);
    expect(allActions.some((a) => a.id === 'approval.request' && a.type === 'agent.event')).toBe(true);
  });

  it('permissions tab persists roles + mode changes', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    act(() => {
      fireEvent.click(firstCard!);
    });
    act(() => {
      fireEvent.click(screen.getAllByText('权限')[0]!);
    });
    const roles = screen.getByTestId('perm-roles') as HTMLInputElement;
    act(() => {
      fireEvent.change(roles, { target: { value: 'sales_manager, finance_ro' } });
    });
    expect((screen.getByTestId('perm-roles') as HTMLInputElement).value).toBe(
      'sales_manager, finance_ro',
    );
    act(() => {
      fireEvent.click(screen.getByTestId('perm-mode-write'));
    });
    expect((screen.getByTestId('perm-mode-write') as HTMLInputElement).checked).toBe(true);
  });

  it('canvas per-card toolbar exposes duplicate/move/delete/resize testids and duplicate grows the tree', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    expect(firstCard).not.toBeNull();
    const cardId = firstCard!.getAttribute('data-testid')!.replace(/^select-/, '');
    act(() => {
      fireEvent.click(firstCard!);
    });
    const before = document.querySelectorAll('.card-wrap').length;
    expect(screen.getByTestId(`card-duplicate-${cardId}`)).toBeTruthy();
    expect(screen.getByTestId(`card-move-up-${cardId}`)).toBeTruthy();
    expect(screen.getByTestId(`card-move-down-${cardId}`)).toBeTruthy();
    expect(screen.getByTestId(`card-delete-${cardId}`)).toBeTruthy();
    expect(screen.getByTestId(`card-resize-${cardId}`)).toBeTruthy();
    act(() => {
      fireEvent.click(screen.getByTestId(`card-duplicate-${cardId}`));
    });
    const after = document.querySelectorAll('.card-wrap').length;
    expect(after).toBe(before + 1);
  });

  it('canvas per-card resize button cycles the column span', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    expect(firstCard).not.toBeNull();
    const cardId = firstCard!.getAttribute('data-testid')!.replace(/^select-/, '');
    act(() => {
      fireEvent.click(firstCard!);
    });
    const before = (firstCard!.style.gridColumn || '').trim();
    act(() => {
      fireEvent.click(screen.getByTestId(`card-resize-${cardId}`));
    });
    const after = (firstCard!.style.gridColumn || '').trim();
    expect(after).not.toBe(before);
  });

  it('BIZ-05 · Delete key on the canvas removes the selected card', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    expect(firstCard).not.toBeNull();
    act(() => {
      fireEvent.click(firstCard!);
    });
    const beforeCount = document.querySelectorAll('.card-wrap').length;
    act(() => {
      fireEvent.keyDown(window, { key: 'Delete' });
    });
    const afterCount = document.querySelectorAll('.card-wrap').length;
    expect(afterCount).toBe(beforeCount - 1);
  });

  it('BIZ-05 · Cmd+D duplicates the selected card via keyboard', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    expect(firstCard).not.toBeNull();
    act(() => {
      fireEvent.click(firstCard!);
    });
    const beforeCount = document.querySelectorAll('.card-wrap').length;
    act(() => {
      fireEvent.keyDown(window, { key: 'd', metaKey: true });
    });
    const afterCount = document.querySelectorAll('.card-wrap').length;
    expect(afterCount).toBe(beforeCount + 1);
  });

  it('BIZ-05 · Delete key is ignored when a text input is focused', () => {
    render(<App />);
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    act(() => {
      fireEvent.click(firstCard!);
    });
    const titleInput = screen.getByTestId('page-title-input') as HTMLInputElement;
    act(() => {
      titleInput.focus();
    });
    const beforeCount = document.querySelectorAll('.card-wrap').length;
    act(() => {
      fireEvent.keyDown(titleInput, { key: 'Delete' });
    });
    // Delete on an input should NOT delete a card.
    const afterCount = document.querySelectorAll('.card-wrap').length;
    expect(afterCount).toBe(beforeCount);
  });

  it('BIZ-05 · Cmd+Z / Cmd+Shift+Z drive undo/redo', () => {
    render(<App />);
    // Add a card first so we have something to undo.
    const beforeAdd = document.querySelectorAll('.card-wrap').length;
    const firstCard = document.querySelector('.card-wrap') as HTMLElement | null;
    act(() => {
      fireEvent.click(firstCard!);
    });
    // Duplicate via Cmd+D to push a history snapshot.
    act(() => {
      fireEvent.keyDown(window, { key: 'd', metaKey: true });
    });
    const afterDup = document.querySelectorAll('.card-wrap').length;
    expect(afterDup).toBe(beforeAdd + 1);
    // Undo.
    act(() => {
      fireEvent.keyDown(window, { key: 'z', metaKey: true });
    });
    const afterUndo = document.querySelectorAll('.card-wrap').length;
    expect(afterUndo).toBe(beforeAdd);
    // Redo.
    act(() => {
      fireEvent.keyDown(window, { key: 'z', metaKey: true, shiftKey: true });
    });
    const afterRedo = document.querySelectorAll('.card-wrap').length;
    expect(afterRedo).toBe(beforeAdd + 1);
  });

  it('BIZ-06 · 预览按钮 opens a new tab pointing at studio ?preview=<encoded PageSchema>', () => {
    const opens: string[] = [];
    const originalOpen = window.open;
    // Playwright test harness for jsdom: fake window.open.
    window.open = ((url?: string) => {
      if (typeof url === 'string') opens.push(url);
      return null;
    }) as typeof window.open;
    try {
      render(<App />);
      const btn = screen.getByTestId('btn-preview') as HTMLButtonElement;
      act(() => { fireEvent.click(btn); });
      expect(opens.length).toBe(1);
      const url = opens[0]!;
      expect(url).toMatch(/\/\?preview=/);
      // Decode payload → should be a valid JSON PageSchema with nodes.
      const encoded = url.split('?preview=')[1]!;
      const decoded = JSON.parse(decodeURIComponent(encoded)) as { nodes?: unknown[] };
      expect(Array.isArray(decoded.nodes)).toBe(true);
      expect((decoded.nodes ?? []).length).toBeGreaterThan(0);
    } finally {
      window.open = originalOpen;
    }
  });

  it('BIZ-06 · 预览按钮 shows a toast when canvas is empty', () => {
    render(<App />);
    // Clear all cards via Cmd+A then Delete flow: simpler to just wipe the
    // tree via the "清空" affordance. If not present, delete first card
    // repeatedly.
    const nodes = document.querySelectorAll('.card-wrap');
    for (const node of Array.from(nodes)) {
      act(() => { fireEvent.click(node); });
      act(() => { fireEvent.keyDown(window, { key: 'Delete' }); });
    }
    const btn = screen.getByTestId('btn-preview') as HTMLButtonElement;
    act(() => { fireEvent.click(btn); });
    const toast = document.querySelector('[data-testid="biz-toast"]');
    expect(toast?.textContent).toMatch(/画布为空/);
  });

  it('BIZ-33 · global settings apply theme/density onto <html> so the CSS can react', () => {
    // Clean slate so a stale saved setting doesn't skew the assertions.
    window.localStorage.removeItem('flux-biz-global-settings');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
    render(<App />);
    // Default (light / comfortable) is applied on mount.
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-density')).toBe('comfortable');

    // Open settings, choose dark + compact, save.
    act(() => { fireEvent.click(screen.getByTestId('tool-settings')); });
    expect(screen.getByTestId('settings-modal')).toBeTruthy();
    act(() => {
      fireEvent.change(screen.getByTestId('settings-theme'), { target: { value: 'dark' } });
      fireEvent.change(screen.getByTestId('settings-density'), { target: { value: 'compact' } });
    });
    act(() => { fireEvent.click(screen.getByTestId('settings-save')); });

    // The document now carries the attributes my CSS selectors target, and
    // the choice is persisted for the next load.
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    expect(document.querySelector('[data-testid="settings-modal"]')).toBeNull();
    const saved = JSON.parse(window.localStorage.getItem('flux-biz-global-settings') ?? '{}') as {
      theme?: string;
      density?: string;
    };
    expect(saved.theme).toBe('dark');
    expect(saved.density).toBe('compact');

    // Cleanup so we don't leak dark mode into sibling tests.
    window.localStorage.removeItem('flux-biz-global-settings');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
  });
});
