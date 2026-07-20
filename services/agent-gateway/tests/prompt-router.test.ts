import { describe, it, expect } from 'vitest';
import { CLIENT_KIND, EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';
import { AgentSession, type SessionSink } from '../src/session.js';
import { PromptRouter } from '../src/prompt-router.js';
import { MockHermesClient } from '../src/hermes-client.js';
import { createPromptAgent } from '../src/prompt-agent.js';

function memorySink(): { sink: SessionSink; events: StreamEvent[] } {
  const events: StreamEvent[] = [];
  const sink: SessionSink = {
    send: (raw) => {
      const parsed = JSON.parse(raw) as { event: StreamEvent };
      events.push(parsed.event);
    },
    close: () => {},
  };
  return { sink, events };
}

describe('PromptRouter', () => {
  it('routes a sales prompt through the mock client and emits ui.start + ui.done', async () => {
    const { sink, events } = memorySink();
    const session = new AgentSession('sess_1', sink);
    const router = new PromptRouter({ client: new MockHermesClient() });
    await router.runTurn(session, '给我看本周销售数据');
    const kinds = events.map((e) => e.kind);
    expect(kinds).toContain(EVENT_KIND.TextDelta);
    expect(kinds).toContain(EVENT_KIND.UiStart);
    expect(kinds).toContain(EVENT_KIND.UiDone);
    const starts = events.filter((e) => e.kind === EVENT_KIND.UiStart);
    expect(starts.length).toBe(4);
    for (const e of events) {
      expect((e as StreamEvent & { turnId?: string }).turnId).toMatch(/^turn_/);
    }
  });

  it('turnId is monotonic across turns', async () => {
    const { sink, events } = memorySink();
    const session = new AgentSession('sess_2', sink);
    const router = new PromptRouter({ client: new MockHermesClient() });
    await router.runTurn(session, '销售');
    await router.runTurn(session, '订单');
    const turnIds = new Set(events.map((e) => (e as StreamEvent & { turnId?: string }).turnId));
    expect(turnIds.has('turn_1')).toBe(true);
    expect(turnIds.has('turn_2')).toBe(true);
  });

  it('agent-event drilldown triggers a fresh turn with the order-list card', async () => {
    const { sink, events } = memorySink();
    const session = new AgentSession('sess_3', sink);
    const router = new PromptRouter({ client: new MockHermesClient() });
    await router.handleClientMessage(session, {
      kind: CLIENT_KIND.AgentEvent,
      sessionId: 'sess_3',
      id: 'card_1',
      name: 'drilldown',
      payload: { metric: 'sales' },
    });
    const starts = events.filter((e) => e.kind === EVENT_KIND.UiStart) as Array<StreamEvent & { component: string }>;
    expect(starts.some((s) => s.component.startsWith('sales.order-list'))).toBe(true);
  });

  it('user.message payload is treated as user input', async () => {
    const { sink, events } = memorySink();
    const session = new AgentSession('sess_4', sink);
    const router = new PromptRouter({ client: new MockHermesClient() });
    await router.handleClientMessage(session, {
      kind: CLIENT_KIND.AgentEvent,
      sessionId: 'sess_4',
      name: 'user.message',
      payload: { text: '给我看本周销售数据' },
    });
    expect(events.filter((e) => e.kind === EVENT_KIND.UiStart)).toHaveLength(4);
  });

  it('unknown prompt yields only text.delta', async () => {
    const { sink, events } = memorySink();
    const session = new AgentSession('sess_5', sink);
    const router = new PromptRouter({ client: new MockHermesClient() });
    await router.runTurn(session, '你好呀');
    expect(events.some((e) => e.kind === EVENT_KIND.TextDelta)).toBe(true);
    expect(events.some((e) => e.kind === EVENT_KIND.UiStart)).toBe(false);
  });
});

describe('createPromptAgent', () => {
  it('surfaces per-session router', () => {
    const bundle = createPromptAgent({ client: new MockHermesClient() });
    const { sink } = memorySink();
    const a = new AgentSession('s_a', sink);
    const b = new AgentSession('s_b', sink);
    const routerA = bundle.routerFor(a);
    const routerB = bundle.routerFor(b);
    expect(routerA).not.toBe(routerB);
    // Idempotent
    expect(bundle.routerFor(a)).toBe(routerA);
  });
});
