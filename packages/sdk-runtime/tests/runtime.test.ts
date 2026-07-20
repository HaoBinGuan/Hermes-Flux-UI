import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EVENT_KIND, type StreamEvent, type JsonPatch } from '@hermes-flux/protocol';
import {
  CardTree,
  EventDispatcher,
  createCardRuntimeContext,
} from '../src/index.js';

const now = (): string => new Date().toISOString();

function uiStart(
  id = 'c1',
  component = 'sales.metric-card@^1.0.0',
  props: Record<string, unknown> = {},
): StreamEvent {
  return { kind: EVENT_KIND.UiStart, seq: 0, ts: now(), id, component, props };
}
function uiPatch(
  id = 'c1',
  patch: unknown[] = [{ op: 'replace', path: '/value', value: 200 }],
  seq = 1,
): StreamEvent {
  return { kind: EVENT_KIND.UiPatch, seq, ts: now(), id, patch: patch as unknown as JsonPatch };
}
function uiDone(id = 'c1', seq = 2): StreamEvent {
  return { kind: EVENT_KIND.UiDone, seq, ts: now(), id };
}

describe('CardTree', () => {
  let tree: CardTree;
  beforeEach(() => {
    tree = new CardTree();
  });

  it('creates a card', () => {
    const c = tree.createCard({ id: 'x', component: 'a.b@1.0.0', props: { v: 1 } });
    expect(c.status).toBe('streaming');
    expect(tree.get('x')?.props.v).toBe(1);
    expect(tree.size()).toBe(1);
    expect(tree.has('x')).toBe(true);
  });

  it('rejects duplicate id', () => {
    tree.createCard({ id: 'x', component: 'a.b@1.0.0' });
    expect(() => tree.createCard({ id: 'x', component: 'a.b@1.0.0' })).toThrow();
  });

  it('applies JSON patch to props immutably', () => {
    tree.createCard({ id: 'x', component: 'a.b@1.0.0', props: { value: 100 } });
    const next = tree.applyPropPatch('x', [{ op: 'replace', path: '/value', value: 200 }]);
    expect(next.props.value).toBe(200);
    expect(next.patchCount).toBe(1);
  });

  it('rejects invalid patch', () => {
    tree.createCard({ id: 'x', component: 'a.b@1.0.0' });
    expect(() => tree.applyPropPatch('x', 'bogus')).toThrow();
  });

  it('throws when patching unknown card', () => {
    expect(() => tree.applyPropPatch('nope', [{ op: 'add', path: '/a', value: 1 }])).toThrow();
  });

  it('setStatus updates status and clears error on recovery', () => {
    tree.createCard({ id: 'x', component: 'a.b@1.0.0' });
    tree.setStatus('x', 'error', { code: 'X', message: 'oh no' });
    expect(tree.get('x')?.error?.code).toBe('X');
    tree.setStatus('x', 'ready');
    expect(tree.get('x')?.error).toBeUndefined();
  });

  it('incrementToolCount bumps counter', () => {
    tree.createCard({ id: 'x', component: 'a.b@1.0.0' });
    tree.incrementToolCount('x');
    tree.incrementToolCount('x');
    expect(tree.get('x')?.toolCount).toBe(2);
  });

  it('deleteCard removes and notifies', () => {
    tree.createCard({ id: 'x', component: 'a.b@1.0.0' });
    const mutations: string[] = [];
    tree.subscribeCard('x', (_c, m) => mutations.push(m.type));
    tree.deleteCard('x');
    expect(tree.has('x')).toBe(false);
    expect(mutations).toContain('delete');
  });

  it('clear removes all', () => {
    tree.createCard({ id: 'a', component: 'a.b@1.0.0' });
    tree.createCard({ id: 'b', component: 'a.b@1.0.0' });
    tree.clear();
    expect(tree.size()).toBe(0);
  });

  it('tree subscriber sees snapshots', () => {
    const snaps: number[] = [];
    tree.subscribe((cs) => snaps.push(cs.length));
    tree.createCard({ id: 'a', component: 'a.b@1.0.0' });
    tree.createCard({ id: 'b', component: 'a.b@1.0.0' });
    expect(snaps).toEqual([1, 2]);
  });

  it('subscribers do not break on throw', () => {
    tree.subscribe(() => {
      throw new Error('boom');
    });
    tree.subscribeCard('x', () => {
      throw new Error('boom');
    });
    expect(() => tree.createCard({ id: 'x', component: 'a.b@1.0.0' })).not.toThrow();
  });

  it('unsubscribe stops notifications', () => {
    let count = 0;
    const off = tree.subscribe(() => (count += 1));
    tree.createCard({ id: 'a', component: 'a.b@1.0.0' });
    off();
    tree.createCard({ id: 'b', component: 'a.b@1.0.0' });
    expect(count).toBe(1);
  });

  it('unsubscribeCard cleans up empty set', () => {
    tree.createCard({ id: 'a', component: 'a.b@1.0.0' });
    const off = tree.subscribeCard('a', () => {});
    off();
    // Card can still be updated without crash.
    tree.setStatus('a', 'ready');
  });

  it('deleteCard on non-existent id is noop', () => {
    tree.deleteCard('nope'); // no throw
    expect(tree.size()).toBe(0);
  });
});

describe('EventDispatcher', () => {
  let disp: EventDispatcher;
  beforeEach(() => {
    disp = new EventDispatcher();
  });

  it('processes ui.start → ui.patch → ui.done', () => {
    disp.dispatch(uiStart('c1', 'sales.metric-card@^1.0.0', { value: 100 }));
    disp.dispatch(uiPatch('c1', [{ op: 'replace', path: '/value', value: 200 }]));
    disp.dispatch(uiDone('c1'));

    const c = disp.tree.get('c1');
    expect(c?.props.value).toBe(200);
    expect(c?.status).toBe('ready');
    expect(disp.getStats().cardsCreated).toBe(1);
    expect(disp.getStats().patchesApplied).toBe(1);
  });

  it('buffers text.delta per card', () => {
    disp.dispatch({ kind: EVENT_KIND.TextDelta, seq: 0, ts: now(), text: 'hello ' });
    disp.dispatch({ kind: EVENT_KIND.TextDelta, seq: 1, ts: now(), text: 'world' });
    expect(disp.getTextBuffer()).toBe('hello world');
  });

  it('buffers text.delta keyed by cardId when present', () => {
    disp.dispatch({ kind: EVENT_KIND.TextDelta, seq: 0, ts: now(), id: 'c1', text: 'a' });
    disp.dispatch({ kind: EVENT_KIND.TextDelta, seq: 1, ts: now(), id: 'c1', text: 'b' });
    expect(disp.getTextBuffer('c1')).toBe('ab');
    expect(disp.getTextBuffer()).toBe('');
  });

  it('increments toolCount on tool.* events', () => {
    disp.dispatch(uiStart('c1'));
    disp.dispatch({ kind: EVENT_KIND.ToolStart, seq: 1, ts: now(), id: 'c1', tool: 'foo', args: {} });
    disp.dispatch({ kind: EVENT_KIND.ToolResult, seq: 2, ts: now(), id: 'c1', tool: 'foo', ok: true });
    disp.dispatch({ kind: EVENT_KIND.ToolError, seq: 3, ts: now(), id: 'c1', tool: 'foo', code: 'X', message: 'e' });
    expect(disp.tree.get('c1')?.toolCount).toBe(3);
    expect(disp.getStats().toolCallsSeen).toBe(3);
  });

  it('sets card to error state on dispatch error', () => {
    disp.dispatch(uiStart('c1'));
    disp.dispatch(uiPatch('c1', [{ op: 'replace', path: '/nope/deep', value: 1 }]));
    const c = disp.tree.get('c1');
    expect(c?.status).toBe('error');
    expect(c?.error?.code).toBe('DISPATCH_ERROR');
  });

  it('handles session lifecycle silently', () => {
    disp.dispatch({
      kind: EVENT_KIND.SessionOpen,
      seq: 0,
      ts: now(),
      sessionId: 's',
      agentId: 'a',
    });
    disp.dispatch({
      kind: EVENT_KIND.SessionClose,
      seq: 1,
      ts: now(),
      sessionId: 's',
      reason: 'completed',
    });
    disp.dispatch({ kind: EVENT_KIND.Heartbeat, seq: 2, ts: now() });
    expect(disp.tree.size()).toBe(0);
  });

  it('agent.event & error do not mutate tree', () => {
    disp.dispatch({ kind: EVENT_KIND.AgentEvent, seq: 0, ts: now(), name: 'x', payload: {} });
    disp.dispatch({ kind: EVENT_KIND.Error, seq: 1, ts: now(), code: 'X', message: 'e', fatal: false });
    expect(disp.tree.size()).toBe(0);
  });

  it('stream subscribers see every event', () => {
    const seen: string[] = [];
    disp.subscribeStream((e) => seen.push(e.kind));
    disp.dispatch(uiStart('c1'));
    disp.dispatch(uiDone('c1'));
    expect(seen).toEqual([EVENT_KIND.UiStart, EVENT_KIND.UiDone]);
  });

  it('ui.done on unknown card is a no-op', () => {
    disp.dispatch(uiDone('ghost'));
    expect(disp.tree.size()).toBe(0);
  });

  it('subscribeStream returns unsubscribe fn', () => {
    let n = 0;
    const off = disp.subscribeStream(() => (n += 1));
    disp.dispatch({ kind: EVENT_KIND.Heartbeat, seq: 0, ts: now() });
    off();
    disp.dispatch({ kind: EVENT_KIND.Heartbeat, seq: 1, ts: now() });
    expect(n).toBe(1);
  });
});

describe('CardRuntimeContext', () => {
  it('exposes cardId, component, props', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1', 'sales.metric-card@^1.0.0', { value: 100 }));
    const ctx = createCardRuntimeContext({ cardId: 'c1', tree: disp.tree, dispatcher: disp });
    expect(ctx.cardId).toBe('c1');
    expect(ctx.component).toBe('sales.metric-card@^1.0.0');
    expect(ctx.getProps<{ value: number }>().value).toBe(100);
  });

  it('emits via transport.sendAgentEvent', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const transport = { sendAgentEvent: vi.fn() };
    const ctx = createCardRuntimeContext({
      cardId: 'c1',
      tree: disp.tree,
      dispatcher: disp,
      transport: transport as unknown as import('@hermes-flux/sdk-transport').FluxUITransport,
    });
    ctx.emit('drilldown', { region: 'east' });
    expect(transport.sendAgentEvent).toHaveBeenCalledWith('drilldown', { region: 'east' }, 'c1');
  });

  it('requestTool wraps into agent-event', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const transport = { sendAgentEvent: vi.fn() };
    const ctx = createCardRuntimeContext({
      cardId: 'c1',
      tree: disp.tree,
      dispatcher: disp,
      transport: transport as unknown as import('@hermes-flux/sdk-transport').FluxUITransport,
    });
    ctx.requestTool('search', { q: 'x' });
    const [name, payload, cardId] = transport.sendAgentEvent.mock.calls[0] as [
      string,
      Record<string, unknown>,
      string,
    ];
    expect(name).toBe('tool.request');
    expect(payload).toEqual({ tool: 'search', args: { q: 'x' } });
    expect(cardId).toBe('c1');
  });

  it('onUpdate fires on prop changes', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1', 'a.b@1.0.0', { value: 1 }));
    const ctx = createCardRuntimeContext({ cardId: 'c1', tree: disp.tree, dispatcher: disp });
    const seen: number[] = [];
    ctx.onUpdate((c) => seen.push(c.props.value as number));
    disp.dispatch(uiPatch('c1', [{ op: 'replace', path: '/value', value: 42 }]));
    expect(seen).toEqual([42]);
  });

  it('onUpdate ignores delete', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const ctx = createCardRuntimeContext({ cardId: 'c1', tree: disp.tree, dispatcher: disp });
    const seen: string[] = [];
    ctx.onUpdate(() => seen.push('u'));
    disp.tree.deleteCard('c1');
    expect(seen).toEqual([]);
  });

  it('throws when card gone', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const ctx = createCardRuntimeContext({ cardId: 'c1', tree: disp.tree, dispatcher: disp });
    disp.tree.deleteCard('c1');
    expect(() => ctx.getProps()).toThrow();
    expect(() => ctx.component).toThrow();
  });

  it('emit and requestTool are no-op without transport', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const ctx = createCardRuntimeContext({ cardId: 'c1', tree: disp.tree, dispatcher: disp });
    expect(() => ctx.emit('x')).not.toThrow();
    expect(() => ctx.requestTool('t')).not.toThrow();
  });

  it('onAgentEvent fires locally when no transport is present', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const seen: Array<{ name: string; payload: unknown; cardId: string }> = [];
    const ctx = createCardRuntimeContext({
      cardId: 'c1',
      tree: disp.tree,
      dispatcher: disp,
      onAgentEvent: (e) => seen.push(e),
    });
    ctx.emit('drilldown', { region: 'east' });
    ctx.requestTool('search', { q: 'x' });
    expect(seen).toHaveLength(2);
    expect(seen[0]).toEqual({ name: 'drilldown', payload: { region: 'east' }, cardId: 'c1' });
    expect(seen[1]?.name).toBe('tool.request');
  });

  it('onAgentEvent fires alongside transport when both are present', () => {
    const disp = new EventDispatcher();
    disp.dispatch(uiStart('c1'));
    const transport = { sendAgentEvent: vi.fn() };
    const seen: Array<{ name: string; cardId: string }> = [];
    const ctx = createCardRuntimeContext({
      cardId: 'c1',
      tree: disp.tree,
      dispatcher: disp,
      transport: transport as unknown as import('@hermes-flux/sdk-transport').FluxUITransport,
      onAgentEvent: (e) => seen.push({ name: e.name, cardId: e.cardId }),
    });
    ctx.emit('export');
    expect(transport.sendAgentEvent).toHaveBeenCalledWith('export', {}, 'c1');
    expect(seen).toEqual([{ name: 'export', cardId: 'c1' }]);
  });
});
