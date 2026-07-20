// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { AgentDebugChat, reduceAgentDebugEvent, type AgentDebugChatMessage } from '../src/AgentDebugChat.js';
import { createStudioSession } from '../src/App.js';
import { encodeServerEvent } from '@hermes-flux/protocol';
import { EVENT_KIND } from '@hermes-flux/protocol';
import type { StreamEvent } from '@hermes-flux/protocol';

/**
 * Minimal fake WebSocket matching the WSLike surface the transport uses.
 * The test drives lifecycle + inbound frames manually.
 */
class FakeWS {
  static last: FakeWS | null = null;
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: unknown) => unknown) | null = null;
  onmessage: ((ev: { data: unknown }) => unknown) | null = null;
  onerror: ((ev: unknown) => unknown) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => unknown) | null = null;
  constructor(public url: string) {
    FakeWS.last = this;
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.({ reason: 'closed' });
  }
  fireOpen(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  fireEvent(event: StreamEvent): void {
    const envelope = encodeServerEvent(event);
    this.onmessage?.({ data: JSON.stringify(envelope) });
  }
}

afterEach(() => {
  cleanup();
  FakeWS.last = null;
});

describe('reduceAgentDebugEvent', () => {
  it('creates an agent bubble for a text delta and appends card ids for ui.start', () => {
    let messages: AgentDebugChatMessage[] = [];
    let current: string | null = null;
    let r = reduceAgentDebugEvent(messages, current, {
      kind: EVENT_KIND.TextDelta,
      seq: 0,
      ts: 't',
      text: '正在生成…',
    } as unknown as StreamEvent);
    messages = r.messages;
    current = r.currentAgentId;
    expect(messages).toHaveLength(1);
    expect(messages[0]!.role).toBe('agent');

    r = reduceAgentDebugEvent(messages, current, {
      kind: EVENT_KIND.UiStart,
      seq: 1,
      ts: 't',
      id: 'card_x',
      component: 'sales.metric-card@^1.0.0',
      props: {},
    } as unknown as StreamEvent);
    messages = r.messages;
    expect(messages[0]!.cardIds).toContain('card_x');
  });
});

describe('<AgentDebugChat />', () => {
  it('toggles open, sends a prompt, renders streamed cards, and bridges add-to-canvas', async () => {
    const session = createStudioSession();
    const added: Array<{ id: string; component: string }> = [];
    const wsFactory = (url: string): WebSocket => new FakeWS(url) as unknown as WebSocket;

    await act(async () => {
      render(
        <AgentDebugChat
          gatewayUrl="ws://127.0.0.1:8787/flux"
          components={session.components}
          onAddToCanvas={(c) => added.push({ id: c.id, component: c.component })}
          wsFactory={wsFactory}
        />,
      );
    });

    // Panel is collapsed to a FAB initially.
    expect(screen.queryByTestId('studio-agent-chat')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByTestId('studio-agent-toggle'));
    });
    expect(screen.getByTestId('studio-agent-chat')).toBeTruthy();

    // Transport connects: fire open so currentState becomes 'open'.
    const ws = FakeWS.last!;
    await act(async () => {
      ws.fireOpen();
    });
    expect(screen.getByTestId('studio-agent-status').getAttribute('data-status')).toBe('open');

    // Type + send a prompt → user.message frame goes out.
    await act(async () => {
      fireEvent.change(screen.getByTestId('studio-agent-input'), {
        target: { value: '给我看本周销售数据' },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('studio-agent-send'));
    });
    expect(screen.getByTestId('studio-agent-msg-0')).toBeTruthy();
    expect(ws.sent.some((s) => s.includes('user.message'))).toBe(true);

    // Agent streams a metric card back into the panel's own tree.
    await act(async () => {
      const ts = new Date().toISOString();
      ws.fireEvent({ kind: EVENT_KIND.SessionOpen, seq: 0, ts, sessionId: 's', agentId: 'a' } as unknown as StreamEvent);
      ws.fireEvent({
        kind: EVENT_KIND.UiStart,
        seq: 1,
        ts,
        id: 'card_agent_1',
        component: 'sales.metric-card@^1.0.0',
        props: { title: '本周销售额', value: '¥ 1.2M' },
      } as unknown as StreamEvent);
      ws.fireEvent({ kind: EVENT_KIND.UiDone, seq: 2, ts, id: 'card_agent_1' } as unknown as StreamEvent);
    });

    const addBtn = await screen.findByTestId('studio-agent-add-to-canvas-card_agent_1');
    expect(addBtn).toBeTruthy();
    // The Studio canvas tree is still empty (isolation invariant).
    expect(session.tree.list()).toHaveLength(0);

    await act(async () => {
      fireEvent.click(addBtn);
    });
    // Add-to-canvas bridged the card to Studio's session.
    expect(added).toHaveLength(1);
    expect(added[0]!.component).toBe('sales.metric-card@^1.0.0');
  });
});
