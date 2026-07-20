import { describe, it, expect } from 'vitest';
import { EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';
import { InMemoryManifestProvider, RegistryClient } from '@hermes-flux/registry';
import {
  createSalesRegistry,
  emitError,
  emitRender,
  handleFluxUiEmit,
  handleFluxUiRender,
  validateNode,
} from '../src/index.js';
import type { OrchestratorSession } from '../src/types.js';

function memorySession(): { session: OrchestratorSession; events: StreamEvent[] } {
  let seq = 0;
  const events: StreamEvent[] = [];
  const session: OrchestratorSession = {
    sessionId: 'sess_test',
    emit(input) {
      const finalized = {
        ...(input as Record<string, unknown>),
        seq: (input as { seq?: number }).seq ?? seq++,
        ts: (input as { ts?: string }).ts ?? new Date().toISOString(),
      } as unknown as StreamEvent;
      events.push(finalized);
      return finalized;
    },
  };
  return { session, events };
}

describe('validateNode', () => {
  it('accepts a well-formed node (no registry)', async () => {
    const outcome = await validateNode({
      id: 'c1',
      type: 'component',
      component: 'sales.metric-card',
      versionRange: '^1.0.0',
      props: { title: 'Sales', value: 100 },
    });
    expect(outcome.ok).toBe(true);
  });

  it('rejects malformed dsl (missing id + component)', async () => {
    const outcome = await validateNode({});
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.every((i) => i.code === 'DSL_SCHEMA')).toBe(true);
  });

  it('rejects unknown component', async () => {
    const registry = createSalesRegistry();
    const outcome = await validateNode(
      { id: 'c1', component: 'nope.thing', versionRange: '^1.0.0', props: {} },
      registry,
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues[0]?.code).toBe('COMPONENT_UNKNOWN');
  });

  it('resolves every catalog component (chart / flow / fin / crm)', async () => {
    const registry = createSalesRegistry();
    const cases = [
      { name: 'chart.pie', versionRange: '^1.4.0' },
      { name: 'chart.heatmap', versionRange: '^0.9.0' },
      { name: 'flow.approval-form', versionRange: '^1.2.0' },
      { name: 'fin.expense-form', versionRange: '^1.0.0' },
      { name: 'flow.task-card', versionRange: '^1.0.0' },
      { name: 'flow.release-card', versionRange: '^0.8.0' },
      { name: 'crm.customer-card', versionRange: '^1.0.0' },
    ];
    for (const { name, versionRange } of cases) {
      const outcome = await validateNode(
        { id: `c_${name}`, component: name, versionRange, props: {} },
        registry,
      );
      expect(outcome.ok, `expected ${name}@${versionRange} to resolve`).toBe(true);
    }
  });

  it('rejects version miss', async () => {
    const outcome = await validateNode(
      { id: 'c1', component: 'sales.metric-card', versionRange: '^9.0.0', props: {} },
      createSalesRegistry(),
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues[0]?.code).toBe('VERSION_MISS');
  });

  it('rejects denylisted component', async () => {
    const provider = new InMemoryManifestProvider();
    provider.register({
      name: 'sales.metric-card',
      version: '1.0.0',
      remoteEntry: 'local://x',
      exposed: './Component',
      shared: {},
      propsSchema: undefined,
      permissions: [],
    });
    const registry = new RegistryClient({ provider, denylist: ['sales.metric-card'] });
    const outcome = await validateNode(
      { id: 'c1', component: 'sales.metric-card', versionRange: '^1.0.0', props: {} },
      registry,
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues[0]?.code).toBe('COMPONENT_DENIED');
  });
});

describe('emitRender', () => {
  it('emits ui.start + ui.done per valid node', async () => {
    const { session, events } = memorySession();
    const result = await emitRender(
      session,
      [
        { id: 'c1', component: 'sales.metric-card', versionRange: '^1.0.0', props: {} },
        { id: 'c2', component: 'sales.trend-chart', versionRange: '^2.0.0', props: {} },
      ],
      { registry: createSalesRegistry(), turnId: 'turn_1', traceId: 'trace_1' },
    );
    expect(result.errors).toHaveLength(0);
    expect(events.map((e) => e.kind)).toEqual([
      EVENT_KIND.UiStart,
      EVENT_KIND.UiDone,
      EVENT_KIND.UiStart,
      EVENT_KIND.UiDone,
    ]);
    const start = events[0] as StreamEvent & { turnId?: string; resolvedVersion?: string };
    expect(start.turnId).toBe('turn_1');
    expect(start.resolvedVersion).toBe('1.0.3');
  });

  it('emits `error` for invalid nodes but continues with valid ones', async () => {
    const { session, events } = memorySession();
    const result = await emitRender(
      session,
      [
        { id: 'bad' },
        { id: 'c1', component: 'sales.metric-card', versionRange: '^1.0.0', props: {} },
      ],
      { registry: createSalesRegistry() },
    );
    expect(result.errors.length).toBeGreaterThan(0);
    const kinds = events.map((e) => e.kind);
    expect(kinds).toContain(EVENT_KIND.Error);
    expect(kinds).toContain(EVENT_KIND.UiStart);
    expect(kinds).toContain(EVENT_KIND.UiDone);
  });

  it('skips ui.done when emitDone=false', async () => {
    const { session, events } = memorySession();
    await emitRender(
      session,
      [{ id: 'c1', component: 'sales.metric-card', versionRange: '^1.0.0', props: {} }],
      { registry: createSalesRegistry(), emitDone: false },
    );
    expect(events.map((e) => e.kind)).toEqual([EVENT_KIND.UiStart]);
  });
});

describe('emitError', () => {
  it('joins issues into a single message', () => {
    const { session, events } = memorySession();
    emitError(
      session,
      [
        { code: 'DSL_SCHEMA', message: 'bad id' },
        { code: 'PROPS_SCHEMA', message: 'title required', path: 'props.title' },
      ],
      { turnId: 't1' },
    );
    const ev = events[0] as StreamEvent & { code?: string; message?: string; turnId?: string };
    expect(ev.kind).toBe(EVENT_KIND.Error);
    expect(ev.message).toContain('DSL_SCHEMA');
    expect(ev.message).toContain('props.title');
    expect(ev.turnId).toBe('t1');
  });

  it('accepts a plain string', () => {
    const { session, events } = memorySession();
    emitError(session, 'boom');
    const ev = events[0] as StreamEvent & { message?: string };
    expect(ev.message).toBe('boom');
  });
});

describe('handleFluxUiRender', () => {
  const registry = createSalesRegistry();

  it('accepts a JSON string of args', async () => {
    const { session, events } = memorySession();
    const argumentsRaw = JSON.stringify({
      nodes: [
        { id: 'c1', component: 'sales.metric-card', versionRange: '^1.0.0', props: { title: 'a' } },
      ],
    });
    const r = await handleFluxUiRender({ session, argumentsRaw, registry });
    expect(r.ok).toBe(true);
    expect(events.some((e) => e.kind === EVENT_KIND.UiStart)).toBe(true);
  });

  it('emits error on malformed JSON', async () => {
    const { session, events } = memorySession();
    const r = await handleFluxUiRender({ session, argumentsRaw: '{bad', registry });
    expect(r.ok).toBe(false);
    expect(events[0]?.kind).toBe(EVENT_KIND.Error);
  });

  it('emits error on schema mismatch (empty nodes)', async () => {
    const { session, events } = memorySession();
    const r = await handleFluxUiRender({ session, argumentsRaw: { nodes: [] }, registry });
    expect(r.ok).toBe(false);
    expect(events.some((e) => e.kind === EVENT_KIND.Error)).toBe(true);
  });
});

describe('handleFluxUiEmit', () => {
  it('turns text.delta payload into a TextDelta event', () => {
    const { session, events } = memorySession();
    handleFluxUiEmit({
      session,
      argumentsRaw: { name: 'text.delta', payload: { text: 'hi' } },
    });
    const td = events[0] as StreamEvent & { text?: string };
    expect(td.kind).toBe(EVENT_KIND.TextDelta);
    expect(td.text).toBe('hi');
  });

  it('emits ui.patch when cardId + valid patch are provided', () => {
    const { session, events } = memorySession();
    handleFluxUiEmit({
      session,
      argumentsRaw: {
        cardId: 'card_1',
        name: 'ui.patch',
        payload: { patch: [{ op: 'replace', path: '/props/value', value: 42 }] },
      },
    });
    const ev = events[0] as StreamEvent & { id?: string };
    expect(ev.kind).toBe(EVENT_KIND.UiPatch);
    expect(ev.id).toBe('card_1');
  });

  it('emits ui.done when cardId is provided', () => {
    const { session, events } = memorySession();
    handleFluxUiEmit({ session, argumentsRaw: { cardId: 'card_1', name: 'ui.done', payload: {} } });
    expect(events[0]?.kind).toBe(EVENT_KIND.UiDone);
  });

  it('emits tool.start and tool.result', () => {
    const { session, events } = memorySession();
    handleFluxUiEmit({
      session,
      argumentsRaw: { name: 'tool.start', payload: { tool: 'search', id: 't1', args: { q: 'hi' } } },
    });
    handleFluxUiEmit({
      session,
      argumentsRaw: { name: 'tool.result', payload: { tool: 'search', id: 't1', ok: true, result: { hits: 1 } } },
    });
    expect(events.map((e) => e.kind)).toEqual([EVENT_KIND.ToolStart, EVENT_KIND.ToolResult]);
  });

  it('emits agent.event for unknown names', () => {
    const { session, events } = memorySession();
    handleFluxUiEmit({ session, argumentsRaw: { name: 'weird', payload: {} } });
    const ev = events[0] as StreamEvent & { name?: string };
    expect(ev.kind).toBe(EVENT_KIND.AgentEvent);
    expect(ev.name).toBe('weird');
  });

  it('errors when ui.patch is missing cardId', () => {
    const { session, events } = memorySession();
    const r = handleFluxUiEmit({
      session,
      argumentsRaw: { name: 'ui.patch', payload: { patch: [{ op: 'replace', path: '/x', value: 1 }] } },
    });
    expect(r.ok).toBe(false);
    const ev = events[0] as StreamEvent & { code?: string };
    expect(ev.kind).toBe(EVENT_KIND.Error);
    expect(ev.code).toBe('FLUX_UI_EMIT_BAD_ARGS');
  });
});
