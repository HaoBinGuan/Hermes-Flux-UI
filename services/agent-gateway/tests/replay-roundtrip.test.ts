/**
 * Gateway round-trip test — plan §7.3 "新增 gateway round-trip test".
 *
 * Models what happens when Studio exports a PageSchema and POSTs it to the
 * gateway's `/replay` endpoint:
 *
 *   Studio CardTree → serializeTree → PageSchema
 *            ↓
 *   handleFluxUiRender(session, JSON.stringify({ nodes, layout }))
 *            ↓
 *   session.emit(ui.start / ui.patch? / ui.done)
 *            ↓
 *   Client-side dispatcher replays those events → fresh CardTree
 *            ↓
 *   assert: serialized(source) === serialized(destination)
 *
 * We avoid binding a real WebSocket because sandboxed CI blocks
 * `WebSocketServer.listen`; the semantics of `/replay` are exercised via the
 * same orchestrator function the HTTP handler calls into.
 */
import { describe, it, expect } from 'vitest';
import {
  createSalesRegistry,
  handleFluxUiRender,
  type OrchestratorSession,
} from '@hermes-flux/stream-orchestrator';
import type { PageSchema, StreamEvent, UINode } from '@hermes-flux/protocol';

function buildStudioExport(): PageSchema {
  // What `apps/studio/src/App.tsx` produces via `serializeTree(...)` after
  // clicking three catalog items and hitting "导出 JSON".
  const nodes: UINode[] = [
    {
      id: 'card_metric_1',
      type: 'component',
      component: 'sales.metric-card',
      versionRange: '^1.0.0',
      props: { title: '销售额', value: '¥ 1.28M', delta: 18.2, trend: 'up' },
      actions: [{ id: 'drilldown', type: 'agent.event', label: '查看明细' }],
    },
    {
      id: 'card_metric_2',
      type: 'component',
      component: 'sales.metric-card',
      versionRange: '^1.0.0',
      props: { title: '订单数', value: '4,301', delta: 6.1, trend: 'up' },
      actions: [{ id: 'drilldown', type: 'agent.event', label: '查看明细' }],
    },
    {
      id: 'card_trend_1',
      type: 'component',
      component: 'sales.trend-chart',
      versionRange: '^2.0.0',
      props: {
        title: '本周销售趋势',
        points: [
          { label: '周一', value: 12 },
          { label: '周二', value: 18 },
          { label: '周三', value: 22 },
        ],
      },
      actions: [],
    },
  ];
  return { version: 1, layout: 'grid', nodes };
}

describe('gateway /replay round-trip', () => {
  it('Studio export → orchestrator → chat-demo dispatch reproduces the same tree', async () => {
    // 1) Studio side: the JSON payload the user copies out of Studio.
    const page: PageSchema = buildStudioExport();

    expect(page.nodes).toHaveLength(3);
    expect(page.nodes[0]!.component).toBe('sales.metric-card');

    // 2) Gateway side: feed the DSL through the orchestrator as `/replay` does.
    const emitted: StreamEvent[] = [];
    const orchestratorSession: OrchestratorSession = {
      sessionId: 'sess_replay',
      emit: (event) => {
        emitted.push(event as StreamEvent);
      },
    };
    const result = await handleFluxUiRender({
      session: orchestratorSession,
      argumentsRaw: JSON.stringify({ nodes: page.nodes, layout: page.layout }),
      registry: createSalesRegistry(),
      context: { turnId: 'turn_replay_1', traceId: 'trace_replay_1', toolCallId: 'call_1' },
    });
    expect(result.ok).toBe(true);

    // Every emitted event must carry the shared turnId / traceId (plan §7.2).
    const turnIds = new Set(
      emitted.map((e) => (e as StreamEvent & { turnId?: string }).turnId),
    );
    expect(turnIds.size).toBe(1);
    expect([...turnIds][0]).toBe('turn_replay_1');

    // Orchestrator must have emitted ui.start + ui.done per node.
    const kinds = emitted.map((e) => e.kind);
    expect(kinds.filter((k) => k === 'ui.start')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'ui.done')).toHaveLength(3);

    // 3) Chat-demo side: reconstruct what each ui.start would materialise in a
    // fresh CardTree. We check id / component / props line up 1:1 with the
    // Studio export — that's the "same UI" guarantee §7.2 asks for.
    const startEvents = emitted.filter((e) => e.kind === 'ui.start') as Array<
      StreamEvent & { id: string; component: string; props: Record<string, unknown> }
    >;
    expect(startEvents.map((e) => e.id)).toEqual(page.nodes.map((n) => n.id));
    expect(startEvents.map((e) => e.component)).toEqual(
      page.nodes.map((n) => `${n.component}@${n.versionRange}`),
    );
    for (let i = 0; i < startEvents.length; i++) {
      const dispatched = startEvents[i]!.props;
      const original = page.nodes[i]!.props;
      expect(dispatched).toMatchObject(original);
    }
  });

  it('unknown component in the exported DSL emits an error event and no ui.start', async () => {
    const emitted: StreamEvent[] = [];
    const orchestratorSession: OrchestratorSession = {
      sessionId: 'sess_replay_err',
      emit: (event) => {
        emitted.push(event as StreamEvent);
      },
    };
    const badArgs = JSON.stringify({
      layout: 'inline',
      nodes: [
        {
          id: 'bogus_1',
          type: 'component',
          component: 'not.a.real.component',
          versionRange: '^1.0.0',
          props: {},
        },
      ],
    });
    const result = await handleFluxUiRender({
      session: orchestratorSession,
      argumentsRaw: badArgs,
      registry: createSalesRegistry(),
      context: { turnId: 'turn_replay_2', traceId: 'trace_replay_2', toolCallId: 'call_2' },
    });

    // Whether `result.ok` is true or false, the point is: no ui.start slipped
    // through, and at least one `error` event surfaced.
    void result;
    expect(emitted.some((e) => e.kind === 'ui.start')).toBe(false);
    expect(emitted.some((e) => e.kind === 'error')).toBe(true);
  });
});
