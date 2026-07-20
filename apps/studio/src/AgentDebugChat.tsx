import { useEffect, useMemo, useRef, useState } from 'react';
import { CardTree, EventDispatcher, type CardNode } from '@hermes-flux/sdk-runtime';
import { FluxUICard, FluxUIProvider, type LocalComponentRegistry } from '@hermes-flux/sdk-react';
import { FluxUITransport, type TransportState } from '@hermes-flux/sdk-transport';
import type { StreamEvent } from '@hermes-flux/protocol';
import { EVENT_KIND } from '@hermes-flux/protocol';

export interface AgentDebugChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  cardIds: string[];
}

export interface AgentDebugCardSnapshot {
  id: string;
  component: string;
  props: Record<string, unknown>;
}

export interface AgentDebugChatProps {
  gatewayUrl: string;
  components: LocalComponentRegistry;
  onAddToCanvas: (card: AgentDebugCardSnapshot) => void;
  wsFactory?: (url: string) => WebSocket;
  initiallyOpen?: boolean;
  onTransportReady?: (transport: FluxUITransport) => void;
}

function statusLabel(state: TransportState): string {
  switch (state) {
    case 'idle':
      return '未连接';
    case 'connecting':
      return '连接中...';
    case 'open':
      return '已连接';
    case 'reconnecting':
      return '重连中...';
    case 'closed':
      return '已断开';
    case 'failed':
      return '连接失败';
    default:
      return String(state);
  }
}

export function reduceAgentDebugEvent(
  messages: AgentDebugChatMessage[],
  currentAgentId: string | null,
  event: StreamEvent,
): { messages: AgentDebugChatMessage[]; currentAgentId: string | null } {
  const targetAgent =
    currentAgentId ?? [...messages].reverse().find((m) => m.role === 'agent')?.id ?? null;
  switch (event.kind) {
    case EVENT_KIND.SessionOpen:
      return { messages, currentAgentId: null };
    case EVENT_KIND.TextDelta: {
      const delta = (event as StreamEvent & { text?: string }).text ?? '';
      if (!targetAgent) {
        const id = `am_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        return {
          messages: [...messages, { id, role: 'agent', text: delta, cardIds: [] }],
          currentAgentId: id,
        };
      }
      return {
        messages: messages.map((m) =>
          m.id === targetAgent ? { ...m, text: m.text + delta } : m,
        ),
        currentAgentId: targetAgent,
      };
    }
    case EVENT_KIND.UiStart: {
      const startEv = event as StreamEvent & { id?: string };
      const cardId = typeof startEv.id === 'string' ? startEv.id : null;
      if (!cardId) return { messages, currentAgentId: targetAgent };
      let attachTo = targetAgent;
      let next = messages;
      if (!attachTo) {
        attachTo = `am_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        next = [...messages, { id: attachTo, role: 'agent', text: '', cardIds: [] }];
      }
      return {
        messages: next.map((m) =>
          m.id === attachTo && !m.cardIds.includes(cardId)
            ? { ...m, cardIds: [...m.cardIds, cardId] }
            : m,
        ),
        currentAgentId: attachTo,
      };
    }
    default:
      return { messages, currentAgentId: targetAgent };
  }
}

export function AgentDebugChat(props: AgentDebugChatProps): JSX.Element {
  const [open, setOpen] = useState<boolean>(Boolean(props.initiallyOpen));
  const [messages, setMessages] = useState<AgentDebugChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<TransportState>('idle');
  const [revision, setRevision] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const currentAgentRef = useRef<string | null>(null);
  const messagesRef = useRef<AgentDebugChatMessage[]>([]);

  const treeRef = useRef<CardTree | null>(null);
  const dispatcherRef = useRef<EventDispatcher | null>(null);
  if (!treeRef.current) treeRef.current = new CardTree();
  if (!dispatcherRef.current) dispatcherRef.current = new EventDispatcher(treeRef.current);

  const [transport, setTransport] = useState<FluxUITransport | null>(null);
  useEffect(() => {
    if (!open) return;
    const factory =
      props.wsFactory ?? ((u: string) => new WebSocket(u) as unknown as never);
    const t = new FluxUITransport({
      url: props.gatewayUrl,
      wsFactory: factory as (u: string) => never,
      onEvent: () => {
        /* real sink installed via setEventSink below */
      },
      onStateChange: (s) => setStatus(s),
      onError: () => setStatus('closed'),
    });
    setTransport(t);
    props.onTransportReady?.(t);
    t.open();
    return () => {
      t.close();
      setTransport(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, props.gatewayUrl]);

  useEffect(() => {
    if (!transport) return;
    const dispatcher = dispatcherRef.current!;
    const originalSink = transport.setEventSink((event: StreamEvent) => {
      dispatcher.dispatch(event);
      const before = messagesRef.current;
      const reduced = reduceAgentDebugEvent(before, currentAgentRef.current, event);
      currentAgentRef.current = reduced.currentAgentId;
      messagesRef.current = reduced.messages;
      setMessages(reduced.messages);
      setRevision((n) => n + 1);
    });
    return () => {
      transport.setEventSink(originalSink);
    };
  }, [transport]);

  const send = (): void => {
    const trimmed = input.trim();
    if (!trimmed) return;
    const userMsg: AgentDebugChatMessage = {
      id: `um_${Date.now().toString(36)}`,
      role: 'user',
      text: trimmed,
      cardIds: [],
    };
    const next = [...messagesRef.current, userMsg];
    messagesRef.current = next;
    setMessages(next);
    setInput('');
    if (!transport) return;
    const trySend = (attempt = 0): void => {
      if (transport.currentState === 'open') {
        transport.sendAgentEvent('user.message', { text: trimmed });
        return;
      }
      if (attempt > 20) return;
      setTimeout(() => trySend(attempt + 1), 100);
    };
    trySend();
  };

  const flashToast = (text: string): void => {
    setToast(text);
    window.setTimeout(() => setToast(null), 1800);
  };

  const debugTree = treeRef.current!;
  const cardsById = useMemo<Record<string, CardNode>>(() => {
    void revision;
    const map: Record<string, CardNode> = {};
    for (const c of debugTree.list()) map[c.id] = c;
    return map;
  }, [debugTree, revision]);

  const handleAddToCanvas = (cardId: string): void => {
    const card = cardsById[cardId];
    if (!card) return;
    props.onAddToCanvas({ id: card.id, component: card.component, props: { ...card.props } });
    flashToast(`已加入画布 · ${card.component}`);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="studio-agent-fab"
          data-testid="studio-agent-toggle"
          aria-pressed={open}
          onClick={() => setOpen(true)}
          title="打开 Agent 调试对话"
        >
          <span aria-hidden>AI</span> Agent 调试
        </button>
      )}
      {open && (
        <FluxUIProvider
          tree={debugTree}
          dispatcher={dispatcherRef.current!}
          components={props.components}
        >
          <aside className="studio-agent-panel" data-testid="studio-agent-chat">
            <header className="studio-agent-head">
              <div className="studio-agent-title">Agent 调试对话</div>
              <span
                className={`studio-agent-status status-${status}`}
                data-testid="studio-agent-status"
                data-status={status}
              >
                {statusLabel(status)}
              </span>
              <button
                type="button"
                className="studio-agent-close"
                data-testid="studio-agent-close"
                onClick={() => setOpen(false)}
                aria-label="收起 Agent 调试"
                title="收起 Agent 调试"
              >
                x
              </button>
            </header>
            <div className="studio-agent-body">
              {messages.length === 0 && (
                <div className="studio-agent-empty" data-testid="studio-agent-empty">
                  和 Agent 说句话，比如“给我看本周销售数据”，Agent 输出的卡片会在这里预览，可一键加入画布。
                </div>
              )}
              {messages.map((m, i) => (
                <div
                  key={m.id}
                  className={`studio-agent-msg role-${m.role}`}
                  data-testid={`studio-agent-msg-${i}`}
                >
                  {m.text && <div className="studio-agent-msg-text">{m.text}</div>}
                  {m.cardIds.length > 0 && (
                    <div className="studio-agent-cards">
                      {m.cardIds.map((cid) => {
                        const card = cardsById[cid];
                        if (!card) return null;
                        return (
                          <div key={cid} className="studio-agent-card">
                            <div className="studio-agent-card-view">
                              <FluxUICard cardId={cid} />
                            </div>
                            <button
                              type="button"
                              className="studio-agent-add"
                              data-testid={`studio-agent-add-to-canvas-${cid}`}
                              onClick={() => handleAddToCanvas(cid)}
                              title="把这张卡片加入 Studio 画布"
                            >
                              + 加入画布
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <footer className="studio-agent-composer">
              <input
                className="studio-agent-input"
                data-testid="studio-agent-input"
                value={input}
                placeholder="给 Agent 发一句话…"
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                type="button"
                className="studio-agent-send"
                data-testid="studio-agent-send"
                onClick={send}
              >
                发送
              </button>
            </footer>
            {toast && (
              <div className="studio-agent-toast" data-testid="studio-agent-toast">
                {toast}
              </div>
            )}
          </aside>
        </FluxUIProvider>
      )}
    </>
  );
}
