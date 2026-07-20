import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { FluxUIProvider, LocalComponentRegistry, FluxUIRenderer } from '@hermes-flux/sdk-react';
import { EventDispatcher, CardTree } from '@hermes-flux/sdk-runtime';
import { EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';
import {
  MetricCard,
  OrderList,
  TrendChart,
  registerSalesComponents,
  SALES_COMPONENTS,
} from '../src/index.js';

const now = (): string => new Date().toISOString();
function uiStart(id: string, component: string, props: Record<string, unknown>): StreamEvent {
  return { kind: EVENT_KIND.UiStart, seq: 0, ts: now(), id, component, props };
}
function dispatch(disp: EventDispatcher, ev: StreamEvent): void {
  act(() => {
    disp.dispatch(ev);
  });
}

afterEach(() => cleanup());

describe('MetricCard', () => {
  let tree: CardTree;
  let dispatcher: EventDispatcher;
  let components: LocalComponentRegistry;

  beforeEach(() => {
    tree = new CardTree();
    dispatcher = new EventDispatcher(tree);
    components = new LocalComponentRegistry();
    components.register('sales.metric-card', MetricCard as never);
  });

  function mount(): void {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
  }

  it('renders title, value and unit', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: '销售额', value: 12345, unit: '元' }));
    const el = screen.getByTestId('metric-销售额');
    expect(el.textContent).toContain('12345');
    expect(el.textContent).toContain('元');
    expect(el.textContent).toContain('销售额');
  });

  it('renders positive delta with up trend', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: 'A', value: 1, delta: 10 }));
    expect(screen.getByTestId('metric-A').getAttribute('data-trend')).toBe('up');
    expect(screen.getByTestId('delta-A').textContent).toBe('+10%');
  });

  it('renders negative delta with down trend', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: 'B', value: 1, delta: -5 }));
    expect(screen.getByTestId('metric-B').getAttribute('data-trend')).toBe('down');
  });

  it('flat trend when delta = 0', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: 'C', value: 1, delta: 0 }));
    expect(screen.getByTestId('metric-C').getAttribute('data-trend')).toBe('flat');
  });

  it('respects explicit trend prop', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: 'D', value: 1, trend: 'up' }));
    expect(screen.getByTestId('metric-D').getAttribute('data-trend')).toBe('up');
  });

  it('click without transport does not throw', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: 'Rev', value: 1 }));
    expect(() => fireEvent.click(screen.getByTestId('metric-Rev'))).not.toThrow();
  });

  it('renders loading skeleton', () => {
    mount();
    dispatch(dispatcher, uiStart('m1', 'sales.metric-card', { title: 'Load', value: '-', loading: true }));
    expect(screen.getByTestId('metric-Load').className).toContain('loading');
  });
});

describe('OrderList', () => {
  let tree: CardTree;
  let dispatcher: EventDispatcher;
  let components: LocalComponentRegistry;

  beforeEach(() => {
    tree = new CardTree();
    dispatcher = new EventDispatcher(tree);
    components = new LocalComponentRegistry();
    components.register('sales.order-list', OrderList as never);
  });

  function mount(): void {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
  }

  it('renders rows with status', () => {
    mount();
    dispatch(
      dispatcher,
      uiStart('o1', 'sales.order-list', {
        rows: [
          { id: 'A', customer: 'Alice', amount: 100, status: 'paid', createdAt: now() },
          { id: 'B', customer: 'Bob', amount: 50, status: 'pending', createdAt: now() },
        ],
      }),
    );
    expect(screen.getByTestId('order-A').textContent).toContain('Alice');
    expect(screen.getByTestId('order-A').textContent).toContain('已支付');
    expect(screen.getByTestId('order-B').textContent).toContain('待支付');
  });

  it('renders totalCount when provided', () => {
    mount();
    dispatch(
      dispatcher,
      uiStart('o1', 'sales.order-list', {
        rows: [{ id: 'A', customer: 'Alice', amount: 100, status: 'paid', createdAt: now() }],
        totalCount: 42,
      }),
    );
    expect(screen.getByTestId('order-list').textContent).toContain('共 42 条');
  });

  it('renders empty state', () => {
    mount();
    dispatch(dispatcher, uiStart('o1', 'sales.order-list', { rows: [] }));
    expect(screen.getByTestId('order-list-empty')).toBeTruthy();
  });

  it('renders loading state', () => {
    mount();
    dispatch(dispatcher, uiStart('o1', 'sales.order-list', { rows: [], loading: true }));
    expect(screen.getByTestId('order-list-loading')).toBeTruthy();
  });

  it('row click fires without transport', () => {
    mount();
    dispatch(
      dispatcher,
      uiStart('o1', 'sales.order-list', {
        rows: [{ id: 'A', customer: 'Alice', amount: 100, status: 'paid', createdAt: now() }],
      }),
    );
    expect(() => fireEvent.click(screen.getByTestId('order-A'))).not.toThrow();
  });

  it('renders all four status labels', () => {
    mount();
    dispatch(
      dispatcher,
      uiStart('o1', 'sales.order-list', {
        rows: [
          { id: 'A', customer: 'A', amount: 1, status: 'paid', createdAt: now() },
          { id: 'B', customer: 'B', amount: 1, status: 'pending', createdAt: now() },
          { id: 'C', customer: 'C', amount: 1, status: 'refunded', createdAt: now() },
          { id: 'D', customer: 'D', amount: 1, status: 'cancelled', createdAt: now() },
        ],
      }),
    );
    expect(screen.getByTestId('order-A').textContent).toContain('已支付');
    expect(screen.getByTestId('order-B').textContent).toContain('待支付');
    expect(screen.getByTestId('order-C').textContent).toContain('已退款');
    expect(screen.getByTestId('order-D').textContent).toContain('已取消');
  });
});

describe('TrendChart', () => {
  let tree: CardTree;
  let dispatcher: EventDispatcher;
  let components: LocalComponentRegistry;

  beforeEach(() => {
    tree = new CardTree();
    dispatcher = new EventDispatcher(tree);
    components = new LocalComponentRegistry();
    components.register('sales.trend-chart', TrendChart as never);
  });

  function mount(): void {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
  }

  it('renders line svg with title', () => {
    mount();
    dispatch(
      dispatcher,
      uiStart('t1', 'sales.trend-chart', {
        title: '周销售',
        points: [
          { x: 'Mon', y: 1 },
          { x: 'Tue', y: 3 },
          { x: 'Wed', y: 2 },
        ],
      }),
    );
    const el = screen.getByTestId('trend-周销售');
    expect(el.querySelector('svg')).toBeTruthy();
    expect(el.querySelector('path')).toBeTruthy();
  });

  it('renders empty state', () => {
    mount();
    dispatch(dispatcher, uiStart('t1', 'sales.trend-chart', { title: 'E', points: [] }));
    expect(screen.getByTestId('trend-empty')).toBeTruthy();
  });

  it('renders loading state', () => {
    mount();
    dispatch(dispatcher, uiStart('t1', 'sales.trend-chart', { title: 'L', points: [], loading: true }));
    expect(screen.getByTestId('trend-loading')).toBeTruthy();
  });

  it('handles single-point series', () => {
    mount();
    dispatch(dispatcher, uiStart('t1', 'sales.trend-chart', { title: 'One', points: [{ x: 'Mon', y: 1 }] }));
    expect(screen.getByTestId('trend-One').querySelector('path')?.getAttribute('d')).toContain('M');
  });

  it('handles constant series (range=0)', () => {
    mount();
    dispatch(
      dispatcher,
      uiStart('t1', 'sales.trend-chart', {
        title: 'Flat',
        points: [
          { x: 'Mon', y: 5 },
          { x: 'Tue', y: 5 },
        ],
      }),
    );
    expect(screen.getByTestId('trend-Flat').querySelector('path')).toBeTruthy();
  });

  it('click without transport does not throw', () => {
    mount();
    dispatch(dispatcher, uiStart('t1', 'sales.trend-chart', { title: 'X', points: [{ x: 'a', y: 1 }] }));
    expect(() => fireEvent.click(screen.getByTestId('trend-X').querySelector('svg')!)).not.toThrow();
  });
});

describe('registerSalesComponents', () => {
  it('registers all three components', () => {
    const target = new LocalComponentRegistry();
    registerSalesComponents(target);
    expect(target.has('sales.metric-card')).toBe(true);
    expect(target.has('sales.order-list')).toBe(true);
    expect(target.has('sales.trend-chart')).toBe(true);
    expect(target.size()).toBe(3);
  });

  it('SALES_COMPONENTS map exposes impls', () => {
    expect(Object.keys(SALES_COMPONENTS)).toEqual([
      'sales.metric-card',
      'sales.order-list',
      'sales.trend-chart',
    ]);
  });
});
