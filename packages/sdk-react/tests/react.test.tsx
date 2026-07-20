import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { EVENT_KIND, type StreamEvent, type JsonPatch } from '@hermes-flux/protocol';
import { CardTree, EventDispatcher } from '@hermes-flux/sdk-runtime';
import {
  FluxUIProvider,
  FluxUIRenderer,
  FluxUICard,
  LocalComponentRegistry,
  registerComponent,
  localComponents,
  useAgentText,
  useFluxCard,
  useFluxCards,
  useCardRuntime,
  useFluxTransport,
} from '../src/index.js';

const now = (): string => new Date().toISOString();
function uiStart(id: string, component = 'sales.metric-card@^1.0.0', props: Record<string, unknown> = {}): StreamEvent {
  return { kind: EVENT_KIND.UiStart, seq: 0, ts: now(), id, component, props };
}
function uiPatch(id: string, patch: unknown[], seq = 1): StreamEvent {
  return { kind: EVENT_KIND.UiPatch, seq, ts: now(), id, patch: patch as unknown as JsonPatch };
}

afterEachCleanup();
function afterEachCleanup(): void {
  // Vitest's automatic cleanup is off in this project config; register manually.
  import('vitest').then((v) => v.afterEach(() => cleanup()));
}

describe('FluxUIProvider + Renderer', () => {
  let tree: CardTree;
  let dispatcher: EventDispatcher;
  let components: LocalComponentRegistry;

  beforeEach(() => {
    tree = new CardTree();
    dispatcher = new EventDispatcher(tree);
    components = new LocalComponentRegistry();
    components.register('sales.metric-card', ({ props, card }) => (
      <div data-testid={`card-${card.id}`} data-value={String(props.value ?? '')}>
        {(props.title as string) ?? 'metric'}
      </div>
    ));
  });

  it('renders empty state when no cards', () => {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer emptyState={<span>empty</span>} />
      </FluxUIProvider>,
    );
    expect(screen.getByText('empty')).toBeTruthy();
  });

  it('renders a card after ui.start', () => {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'sales.metric-card@^1.0.0', { title: 'Revenue', value: 100 }));
    });
    const el = screen.getByTestId('card-c1');
    expect(el.textContent).toBe('Revenue');
    expect(el.getAttribute('data-value')).toBe('100');
  });

  it('updates card on ui.patch', () => {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'sales.metric-card@^1.0.0', { title: 'Rev', value: 1 }));
    });
    act(() => {
      dispatcher.dispatch(uiPatch('c1', [{ op: 'replace', path: '/value', value: 999 }]));
    });
    expect(screen.getByTestId('card-c1').getAttribute('data-value')).toBe('999');
  });

  it('falls back when component impl missing', () => {
    const empty = new LocalComponentRegistry();
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={empty}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1'));
    });
    expect(document.querySelector('[data-flux-fallback]')).toBeTruthy();
  });

  it('renders error fallback on card error', () => {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1'));
      tree.setStatus('c1', 'error', { code: 'X', message: 'boom' });
    });
    expect(document.querySelector('[data-flux-error]')).toBeTruthy();
  });

  it('respects filter and sort', () => {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUIRenderer
          filter={(c) => c.id !== 'skip'}
          sort={(a, b) => b.id.localeCompare(a.id)}
        />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('a'));
      dispatcher.dispatch(uiStart('b'));
      dispatcher.dispatch(uiStart('skip'));
    });
    const nodes = document.querySelectorAll('[data-flux-stream] > *');
    expect(nodes.length).toBe(2);
    // First should be 'b' due to reverse sort.
    expect(nodes[0]!.getAttribute('data-card-id') ?? nodes[0]!.getAttribute('data-testid')).toContain('b');
  });

  it('FluxUICard renders single card', () => {
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUICard cardId="c1" />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'sales.metric-card@^1.0.0', { title: 'Solo' }));
    });
    expect(screen.getByTestId('card-c1').textContent).toBe('Solo');
  });

  it('FluxUICard returns null for unknown id', () => {
    const { container } = render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <FluxUICard cardId="nope" />
      </FluxUIProvider>,
    );
    expect(container.textContent).toBe('');
  });

  it('bare-name lookup works when registered by short name', () => {
    const local = new LocalComponentRegistry();
    local.register('sales.metric-card', ({ card }) => <div data-testid="ok">{card.id}</div>);
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={local}>
        <FluxUICard cardId="c1" />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'sales.metric-card@^2.0.0'));
    });
    expect(screen.getByTestId('ok').textContent).toBe('c1');
  });

  it('hooks throw outside provider', () => {
    function Bad(): JSX.Element {
      useFluxCards();
      return <div />;
    }
    // Suppress noisy stderr from React.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Bad />)).toThrow(/inside <FluxUIProvider>/);
    spy.mockRestore();
  });
});

describe('LocalComponentRegistry', () => {
  it('registers, gets, has, size, keys, clear', () => {
    const r = new LocalComponentRegistry();
    r.register('a', () => <div />);
    expect(r.has('a')).toBe(true);
    expect(r.size()).toBe(1);
    expect(r.keys()).toEqual(['a']);
    r.registerAll({ b: () => <div />, c: () => <div /> });
    expect(r.size()).toBe(3);
    expect(r.get('b')).toBeTypeOf('function');
    r.clear();
    expect(r.size()).toBe(0);
  });

  it('registerComponent sugar works with default registry', () => {
    const impl = () => <div />;
    const returned = registerComponent('sugar.x', impl);
    expect(returned).toBe(impl);
    expect(localComponents.has('sugar.x')).toBe(true);
    localComponents.clear();
  });
});

describe('hooks', () => {
  let tree: CardTree;
  let dispatcher: EventDispatcher;
  let components: LocalComponentRegistry;

  beforeEach(() => {
    tree = new CardTree();
    dispatcher = new EventDispatcher(tree);
    components = new LocalComponentRegistry();
  });

  it('useAgentText streams text deltas', () => {
    function TextView(): JSX.Element {
      const t = useAgentText();
      return <div data-testid="txt">{t}</div>;
    }
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <TextView />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch({ kind: EVENT_KIND.TextDelta, seq: 0, ts: now(), text: 'hi ' });
      dispatcher.dispatch({ kind: EVENT_KIND.TextDelta, seq: 1, ts: now(), text: 'there' });
    });
    expect(screen.getByTestId('txt').textContent).toBe('hi there');
  });

  it('useFluxCard returns single card snapshot', () => {
    function CardView(): JSX.Element {
      const c = useFluxCard('c1');
      return <div data-testid="cv">{c?.props.value as string | undefined}</div>;
    }
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <CardView />
      </FluxUIProvider>,
    );
    expect(screen.getByTestId('cv').textContent).toBe('');
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'x@1.0.0', { value: 'V' }));
    });
    expect(screen.getByTestId('cv').textContent).toBe('V');
  });

  it('useCardRuntime returns a live runtime context', () => {
    let captured: unknown;
    function Runner(): JSX.Element {
      const rt = useCardRuntime('c1');
      captured = rt;
      return <div />;
    }
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <Runner />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'x@1.0.0', { value: 42 }));
    });
    expect((captured as { getProps: () => { value: number } }).getProps().value).toBe(42);
  });

  it('useFluxTransport returns undefined when no transport', () => {
    let cap: unknown = 'not-set';
    function T(): JSX.Element {
      cap = useFluxTransport();
      return <div />;
    }
    render(
      <FluxUIProvider tree={tree} dispatcher={dispatcher} components={components}>
        <T />
      </FluxUIProvider>,
    );
    expect(cap).toBeUndefined();
  });

  it('provider forwards emit() to onAgentEvent when no transport is present', () => {
    const captured: Array<{ name: string; payload: unknown; cardId: string }> = [];
    function Emitter(): JSX.Element {
      const rt = useCardRuntime('c1');
      return (
        <button
          type="button"
          data-testid="emit-btn"
          onClick={() => rt.emit('drilldown', { metric: 'sales' })}
        >
          go
        </button>
      );
    }
    render(
      <FluxUIProvider
        tree={tree}
        dispatcher={dispatcher}
        components={components}
        onAgentEvent={(e) => captured.push(e)}
      >
        <Emitter />
      </FluxUIProvider>,
    );
    act(() => {
      dispatcher.dispatch(uiStart('c1', 'sales.metric-card@^1.0.0', { value: 42 }));
    });
    act(() => {
      screen.getByTestId('emit-btn').click();
    });
    expect(captured).toHaveLength(1);
    expect(captured[0]?.name).toBe('drilldown');
    expect(captured[0]?.cardId).toBe('c1');
    expect(captured[0]?.payload).toEqual({ metric: 'sales' });
  });
});
