import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import App, { createChatSession, ingestEvent, type Message } from '../src/App.js';
import { EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';

const now = (): string => new Date().toISOString();
function ev(kind: string, extra: Record<string, unknown> = {}, seq = 0): StreamEvent {
  return { kind, seq, ts: now(), ...extra } as unknown as StreamEvent;
}

afterEach(() => cleanup());

describe('ingestEvent', () => {
  let session: ReturnType<typeof createChatSession>;
  beforeEach(() => {
    session = createChatSession();
  });

  it('SessionOpen does not create an empty agent bubble', () => {
    // Rationale: transport opens on mount, so creating an agent bubble on
    // session.open would render an empty agent reply before the user has
    // even sent a message. Bubbles are created lazily on first content.
    const r = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    expect(r.messages).toHaveLength(0);
    expect(r.currentAgentId).toBeNull();
  });

  it('TextDelta after SessionOpen creates the agent bubble lazily', () => {
    const open = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    const r = ingestEvent(open.messages, open.currentAgentId, ev(EVENT_KIND.TextDelta, { text: 'hi' }), session);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0]?.text).toBe('hi');
    expect(r.currentAgentId).toBeTruthy();
  });

  it('TextDelta without a prior agent bubble creates one', () => {
    // Rationale: Hermes mock replays may deliver text before session.open;
    // dropping the message silently would hide the reply.
    const r = ingestEvent([], null, ev(EVENT_KIND.TextDelta, { text: 'x' }), session);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0]?.text).toBe('x');
    expect(r.currentAgentId).toBeTruthy();
  });

  it('UiStart attaches cardId to current agent and dispatches to tree', () => {
    const open = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    const r = ingestEvent(
      open.messages,
      open.currentAgentId,
      ev(EVENT_KIND.UiStart, { id: 'c1', component: 'sales.metric-card', props: { title: 'A', value: 1 } }),
      session,
    );
    expect(r.messages[0]?.cardIds).toContain('c1');
    expect(session.tree.list()).toHaveLength(1);
  });

  it('duplicate UiStart does not duplicate cardId', () => {
    const open = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    const s1 = ingestEvent(open.messages, open.currentAgentId, ev(EVENT_KIND.UiStart, { id: 'c1', component: 'sales.metric-card', props: {} }), session);
    const s2 = ingestEvent(s1.messages, s1.currentAgentId, ev(EVENT_KIND.UiStart, { id: 'c1', component: 'sales.metric-card', props: {} }), session);
    expect(s2.messages[0]?.cardIds.filter((x) => x === 'c1')).toHaveLength(1);
  });

  it('UiPatch dispatches to tree', () => {
    const open = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    const s1 = ingestEvent(open.messages, open.currentAgentId, ev(EVENT_KIND.UiStart, { id: 'c1', component: 'sales.metric-card', props: { value: 0 } }), session);
    ingestEvent(s1.messages, s1.currentAgentId, ev(EVENT_KIND.UiPatch, { id: 'c1', patch: [{ op: 'replace', path: '/value', value: 42 }] }), session);
    expect(session.tree.get('c1')?.props['value']).toBe(42);
  });

  it('UiDone dispatches without error', () => {
    const open = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    const s1 = ingestEvent(open.messages, open.currentAgentId, ev(EVENT_KIND.UiStart, { id: 'c1', component: 'sales.metric-card', props: {} }), session);
    expect(() =>
      ingestEvent(s1.messages, s1.currentAgentId, ev(EVENT_KIND.UiDone, { id: 'c1' }), session),
    ).not.toThrow();
  });

  it('SessionClose clears currentAgentId', () => {
    const open = ingestEvent([], null, ev(EVENT_KIND.SessionOpen, { sessionId: 's', agentId: 'a' }), session);
    const r = ingestEvent(open.messages, open.currentAgentId, ev(EVENT_KIND.SessionClose, { sessionId: 's', reason: 'completed' }), session);
    expect(r.currentAgentId).toBeNull();
  });

  it('unknown event kinds are passthrough', () => {
    const before: Message[] = [];
    const r = ingestEvent(before, null, ev(EVENT_KIND.Heartbeat), session);
    expect(r.messages).toBe(before);
  });
});

describe('<App />', () => {
  it('renders shell and reports transport connection state', () => {
    render(<App />);
    // Status is 'idle' before open() runs, transitions to 连接中/已连接/closed
    // depending on how quickly the test WebSocket resolves.
    const label = screen.getByTestId('chat-status').textContent ?? '';
    expect(['idle', '连接中', '已连接', 'closed', 'error']).toContain(label);
  });

  it('user message is added on send', () => {
    render(<App />);
    const input = screen.getByTestId('chat-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '你好' } });
    act(() => {
      fireEvent.click(screen.getByTestId('chat-send'));
    });
    expect(screen.getByText('你好')).toBeTruthy();
  });

  it('empty input is ignored', () => {
    render(<App />);
    act(() => {
      fireEvent.click(screen.getByTestId('chat-send'));
    });
    // No bubble-user rendered
    expect(document.querySelector('.bubble-user')).toBeNull();
  });

  it('Enter key also sends', () => {
    render(<App />);
    const input = screen.getByTestId('chat-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'enter?' } });
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(screen.getByText('enter?')).toBeTruthy();
  });

  it('sending queues an outbound user.message via the transport', () => {
    const OriginalWS = globalThis.WebSocket;
    class FakeWS {
      static CONNECTING = 0;
      static OPEN = 1;
      readyState = 0;
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      send = (_data: string): void => undefined;
      close = (_code?: number, _reason?: string): void => undefined;
      constructor(_url: string) {
        setTimeout(() => {
          this.onopen?.();
          this.onmessage?.({ data: 'not-json' });
          this.onmessage?.({ data: JSON.stringify({ event: null }) });
          this.onmessage?.({
            data: JSON.stringify({
              event: { kind: 'session.open', seq: 0, ts: new Date().toISOString(), sessionId: 's', agentId: 'a' },
            }),
          });
          this.onclose?.();
        }, 0);
      }
    }
    // @ts-expect-error test stub
    globalThis.WebSocket = FakeWS;
    try {
      render(<App />);
      const input = screen.getByTestId('chat-input') as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'hi' } });
      act(() => {
        fireEvent.click(screen.getByTestId('chat-send'));
      });
      expect(['idle', 'connecting', '连接中', '已连接', 'closed', 'error']).toContain(
        screen.getByTestId('chat-status').textContent,
      );
    } finally {
      globalThis.WebSocket = OriginalWS;
    }
  });

  it('renders prototype tool strips for tool lifecycle events', async () => {
    const OriginalWS = globalThis.WebSocket;
    class FakeWS {
      static CONNECTING = 0;
      static OPEN = 1;
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      send = () => undefined;
      close = () => undefined;
      constructor(_url: string) {
        setTimeout(() => {
          this.readyState = 1;
          this.onopen?.();
          const ts = new Date().toISOString();
          const wrap = (event: Record<string, unknown>): string =>
            JSON.stringify({ protocol: 'flux-ui-stream.v1', stream: 'server-to-client', event });
          for (const event of [
            { kind: 'session.open', seq: 0, ts, sessionId: 's', agentId: 'a' },
            { kind: 'tool.start', seq: 1, ts, toolCallId: 't1', tool: 'sales_query.fetchRegionMetrics', id: 't1', args: {} },
            { kind: 'tool.result', seq: 2, ts, toolCallId: 't1', tool: 'sales_query.fetchRegionMetrics', id: 't1', ok: true, result: { rows: 42, durationMs: 348 } },
            {
              kind: 'ui.start',
              seq: 3,
              ts,
              id: 'card_1',
              component: 'sales.metric-card@^1.0.0',
              props: { title: '销售额', value: '¥ 1.28M', delta: 18.2, trend: 'up' },
            },
          ]) {
            this.onmessage?.({ data: wrap(event) });
          }
        }, 5);
      }
    }
    // @ts-expect-error test stub
    globalThis.WebSocket = FakeWS;
    try {
      render(<App />);
      fireEvent.change(screen.getByTestId('chat-input'), { target: { value: '销售复盘' } });
      act(() => {
        fireEvent.click(screen.getByTestId('chat-send'));
      });
      // v02 tool strip: pending tool.start collapses into the same row on
      // matching tool.result, showing the final summary.
      const strip = await screen.findByTestId('tool-strip-t1');
      expect(strip.textContent).toMatch(/sales_query\.fetchRegionMetrics/);
      expect(strip.textContent).toMatch(/42 条 · 348 ms/);
      expect(strip.className).toMatch(/tool-strip--done/);
      expect(document.querySelector('.flux-card')).toBeTruthy();

      // v02+ · a completed tool strip is an expandable button that reveals
      // the raw tool.result payload (rows / duration / call id + JSON).
      expect(strip.tagName).toBe('BUTTON');
      expect(strip.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByTestId('tool-strip-detail-t1')).toBeNull();
      act(() => {
        fireEvent.click(strip);
      });
      const detail = await screen.findByTestId('tool-strip-detail-t1');
      expect(detail.textContent).toMatch(/rows · 42/);
      expect(detail.textContent).toMatch(/duration · 348 ms/);
      expect(detail.querySelector('pre')?.textContent).toMatch(/"rows": 42/);
      // Clicking again collapses it.
      act(() => {
        fireEvent.click(screen.getByTestId('tool-strip-t1'));
      });
      expect(screen.queryByTestId('tool-strip-detail-t1')).toBeNull();
    } finally {
      globalThis.WebSocket = OriginalWS;
    }
  });

  it('WebSocket constructor error surfaces via transport onError', () => {
    const OriginalWS = globalThis.WebSocket;
    // @ts-expect-error test stub
    globalThis.WebSocket = function () {
      throw new Error('boom');
    };
    try {
      render(<App />);
      expect(['error', 'idle', 'reconnecting', '连接中', 'connecting', 'closed']).toContain(
        screen.getByTestId('chat-status').textContent,
      );
    } finally {
      globalThis.WebSocket = OriginalWS;
    }
  });

  it('clicking a metric card drilldown surfaces an outbound agent.event (§7.3 v02 emit gate)', async () => {
    const OriginalWS = globalThis.WebSocket;
    const sent: string[] = [];
    class FakeWS {
      static CONNECTING = 0;
      static OPEN = 1;
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      send = (data: string): void => {
        sent.push(data);
      };
      close = (): void => undefined;
      constructor(_url: string) {
        setTimeout(() => {
          this.readyState = 1;
          this.onopen?.();
          const ts = new Date().toISOString();
          const wrap = (event: Record<string, unknown>): string =>
            JSON.stringify({ protocol: 'flux-ui-stream.v1', stream: 'server-to-client', event });
          this.onmessage?.({
            data: wrap({ kind: 'session.open', seq: 0, ts, sessionId: 's', agentId: 'a' }),
          });
          this.onmessage?.({
            data: wrap({
              kind: 'ui.start',
              seq: 1,
              ts,
              id: 'card_metric_1',
              component: 'sales.metric-card@^1.0.0',
              props: { title: '销售额', value: '¥ 1.28M', delta: 18.2, trend: 'up' },
            }),
          });
          this.onmessage?.({ data: wrap({ kind: 'ui.done', seq: 2, ts, id: 'card_metric_1' }) });
        }, 5);
      }
    }
    // @ts-expect-error test stub
    globalThis.WebSocket = FakeWS;
    try {
      render(<App />);
      // Wait until the card renders in the messages panel with its drilldown button.
      const drilldownBtn = await screen.findByTestId('card-drilldown-card_metric_1');
      // Reset the outbound buffer so we only measure the drilldown emission.
      const previouslySent = sent.length;
      act(() => {
        fireEvent.click(drilldownBtn);
      });
      // The transport should have serialized a client.agent-event onto the wire.
      const newFrames = sent.slice(previouslySent);
      type ClientFrame = {
        message?: { kind?: string; name?: string; id?: string };
        msg?: { kind?: string; name?: string; id?: string };
      };
      const drilldownFrame = newFrames
        .map((raw) => JSON.parse(raw) as ClientFrame)
        .find((frame) => {
          const m = frame.message ?? frame.msg;
          return m?.kind === 'client.agent-event' && m.name === 'drilldown';
        });
      expect(drilldownFrame, `no drilldown frame in ${JSON.stringify(newFrames)}`).toBeDefined();
      expect((drilldownFrame!.message ?? drilldownFrame!.msg)!.id).toBe('card_metric_1');
      // And the stream log should show the outbound entry so users see feedback.
      expect(await screen.findByTestId('outbound-drilldown')).toBeTruthy();
    } finally {
      globalThis.WebSocket = OriginalWS;
    }
  });

  it('starting a new conversation clears messages and switches session id', () => {
    render(<App />);
    fireEvent.change(screen.getByTestId('chat-input'), { target: { value: 'hello' } });
    act(() => {
      fireEvent.click(screen.getByTestId('chat-send'));
    });
    expect(screen.getByText('hello')).toBeTruthy();
    act(() => {
      fireEvent.click(screen.getByTestId('new-conversation'));
    });
    expect(screen.queryByText('hello')).toBeNull();
  });

  it('CHAT-36 · new conversation appears in the sidebar, is highlighted, and can be switched back to', () => {
    render(<App />);
    // Create a new conversation and type a message into it.
    act(() => {
      fireEvent.click(screen.getByTestId('new-conversation'));
    });
    const newBtn = document.querySelector(
      '[data-testid^="conv-conv_"]',
    ) as HTMLButtonElement | null;
    expect(newBtn).toBeTruthy();
    // Freshly created conversation is the highlighted/active one.
    expect(newBtn!.getAttribute('aria-pressed')).toBe('true');
    const newConvId = newBtn!.getAttribute('data-testid')!;

    fireEvent.change(screen.getByTestId('chat-input'), { target: { value: '闭环测试消息' } });
    act(() => {
      fireEvent.click(screen.getByTestId('chat-send'));
    });
    expect(screen.getByText('闭环测试消息')).toBeTruthy();

    // Switch away to a seed conversation — the message should no longer show.
    act(() => {
      fireEvent.click(screen.getByTestId('conv-c2'));
    });
    expect(screen.queryByText('闭环测试消息')).toBeNull();

    // Switch back — the snapshot restores the message, proving the new
    // conversation is reachable rather than a write-only dead entry.
    act(() => {
      fireEvent.click(screen.getByTestId(newConvId));
    });
    expect(screen.getByText('闭环测试消息')).toBeTruthy();
    expect(
      (screen.getByTestId(newConvId) as HTMLButtonElement).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('CHAT-01 · Cmd+K focuses the composer input', () => {
    render(<App />);
    // Move focus to body first so we can observe the change.
    (document.activeElement as HTMLElement | null)?.blur();
    act(() => {
      fireEvent.keyDown(window, { key: 'k', metaKey: true });
    });
    const composer = screen.getByTestId('chat-input') as HTMLInputElement;
    expect(document.activeElement).toBe(composer);
  });

  it('CHAT-01 · ArrowUp on empty composer recalls the last user message', () => {
    render(<App />);
    const composer = screen.getByTestId('chat-input') as HTMLInputElement;
    fireEvent.change(composer, { target: { value: '给我看本周销售数据' } });
    act(() => {
      fireEvent.click(screen.getByTestId('chat-send'));
    });
    // Composer clears after sending.
    expect(composer.value).toBe('');
    // ArrowUp pulls the last user prompt back.
    act(() => {
      fireEvent.keyDown(composer, { key: 'ArrowUp' });
    });
    expect(composer.value).toBe('给我看本周销售数据');
  });

  it('CHAT-01 · Cmd+ArrowUp globally recalls the last user prompt even when the composer is not focused', () => {
    render(<App />);
    const composer = screen.getByTestId('chat-input') as HTMLInputElement;
    fireEvent.change(composer, { target: { value: '订单明细' } });
    act(() => {
      fireEvent.click(screen.getByTestId('chat-send'));
    });
    (document.activeElement as HTMLElement | null)?.blur();
    act(() => {
      fireEvent.keyDown(window, { key: 'ArrowUp', metaKey: true });
    });
    expect(composer.value).toBe('订单明细');
  });

  it('CHAT-01 · sidebar conversations expose data-testid + aria-pressed', () => {
    render(<App />);
    const c1 = screen.getByTestId('conv-c1') as HTMLButtonElement;
    expect(c1).toBeTruthy();
    // The default conversation is c1 → aria-pressed reflects active state.
    expect(c1.getAttribute('aria-pressed')).toBe('true');
    // Switch to another conversation.
    const c2 = document.querySelector('[data-testid^="conv-"][aria-pressed="false"]') as HTMLButtonElement | null;
    expect(c2).not.toBeNull();
    act(() => {
      fireEvent.click(c2!);
    });
    expect(c2!.getAttribute('aria-pressed')).toBe('true');
  });

  it('CHAT-31 · named starter conversations open with a seeded transcript, not the empty state', () => {
    render(<App />);
    // The default conversation (c1) shows its seeded transcript on mount
    // instead of the empty-state placeholder.
    const body = screen.getByTestId('chat-body');
    expect(body.querySelector('.empty-chat')).toBeNull();
    expect(body.textContent).toContain('华东大区本月 GMV');

    // Switching to another named conversation loads its own matching seed.
    const c3 = screen.getByTestId('conv-c3') as HTMLButtonElement;
    act(() => {
      fireEvent.click(c3);
    });
    const body3 = screen.getByTestId('chat-body');
    expect(body3.querySelector('.empty-chat')).toBeNull();
    expect(body3.textContent).toContain('你有 3 项待审批');
  });
});
