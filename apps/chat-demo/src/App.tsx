import { useEffect, useMemo, useRef, useState } from 'react';
import { CardTree, EventDispatcher, type CardNode } from '@hermes-flux/sdk-runtime';
import { FluxUIProvider, FluxUIRenderer, LocalComponentRegistry, useCardRuntime, useFluxCard } from '@hermes-flux/sdk-react';
import { registerSalesComponents } from '@hermes-flux/components-sales';
import { registerCatalogComponents } from '@hermes-flux/components-catalog';
import { ThreeColumnShell, InspectorPanel, FluxCardShell } from '@hermes-flux/ui-prototype';
import { conversationGroups, components as registryComponents } from '@hermes-flux/ui-mock';
import type { StreamEvent } from '@hermes-flux/protocol';
import { EVENT_KIND } from '@hermes-flux/protocol';
import { FluxUITransport, type TransportState } from '@hermes-flux/sdk-transport';

export interface Message {
  id: string;
  role: 'user' | 'agent';
  text: string;
  cardIds: string[];
  toolStrips?: ToolStripEntry[];
  turnId?: string;
  traceId?: string;
}

/**
 * Tool activity that flanks a message bubble. `phase` describes the tool
 * lifecycle stage, `summary` is the human-readable one-liner shown in the
 * strip, and `callId` groups the start/result pair (v02 prototype).
 */
export interface ToolStripEntry {
  callId: string;
  tool: string;
  phase: 'pending' | 'done' | 'error';
  summary: string;
  key: string;
  /** Rows returned by the tool result (for the expandable detail view). */
  rows?: number;
  /** Tool wall-clock duration in ms (for the expandable detail view). */
  durationMs?: number;
  /** Raw tool result payload, pretty-printed for the detail view. */
  detail?: string;
}

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'closed' | 'error';

export interface ChatSession {
  tree: CardTree;
  dispatcher: EventDispatcher;
  components: LocalComponentRegistry;
}

export function createChatSession(): ChatSession {
  const tree = new CardTree();
  const dispatcher = new EventDispatcher(tree);
  const components = new LocalComponentRegistry();
  registerSalesComponents(components);
  registerCatalogComponents(components);
  return { tree, dispatcher, components };
}

/**
 * Ingest a stream event: routes UI to the dispatcher, appends text to the
 * current agent message, and returns updated messages.
 */
export function ingestEvent(
  messages: Message[],
  currentAgentId: string | null,
  event: StreamEvent,
  session: ChatSession,
): { messages: Message[]; currentAgentId: string | null } {
  if (
    event.kind === EVENT_KIND.UiStart ||
    event.kind === EVENT_KIND.UiPatch ||
    event.kind === EVENT_KIND.UiDone
  ) {
    session.dispatcher.dispatch(event);
  }
  return ingestEventBubbles(messages, currentAgentId, event);
}

/**
 * Pure reducer used by the App's transport sink. Does NOT touch CardTree
 * (the transport pipeline dispatches to the tree separately). Kept exported
 * so tests can assert bubble transitions in isolation.
 */
export function ingestEventBubbles(
  messages: Message[],
  currentAgentId: string | null,
  event: StreamEvent,
): { messages: Message[]; currentAgentId: string | null } {
  const targetAgentId = currentAgentId ?? [...messages].reverse().find((m) => m.role === 'agent')?.id ?? null;
  const compat = readCompat(event);
  switch (event.kind) {
    case EVENT_KIND.SessionOpen: {
      // Do NOT create an agent bubble on session.open — the WS connects on
      // mount which would produce an empty agent bubble before any user
      // turn, visually placing the (nonexistent) agent reply above the
      // user's first message. Instead, lazily create the bubble when the
      // first text.delta / ui.start / tool.start event arrives for a turn.
      return { messages, currentAgentId: null };
    }
    case EVENT_KIND.TextDelta: {
      // Text may arrive before session.open (e.g. mock replay); create a
      // fresh agent bubble in that case so the user still sees the reply.
      if (!targetAgentId) {
        const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        return {
          messages: [...messages, { id, role: 'agent', text: event.text, cardIds: [], ...compat }],
          currentAgentId: id,
        };
      }
      const updated = messages.map((m) =>
        m.id === targetAgentId
          ? { ...m, text: m.text + event.text, ...applyCompat(m, compat) }
          : m,
      );
      return { messages: updated, currentAgentId: targetAgentId };
    }
    case EVENT_KIND.UiStart: {
      let messagesForCard = messages;
      let attachTo = targetAgentId;
      if (!attachTo) {
        const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        messagesForCard = [...messages, { id, role: 'agent', text: '', cardIds: [], ...compat }];
        attachTo = id;
      }
      const updated = messagesForCard.map((m) =>
        m.id === attachTo && !m.cardIds.includes(event.id)
          ? { ...m, cardIds: [...m.cardIds, event.id], ...applyCompat(m, compat) }
          : m,
      );
      return { messages: updated, currentAgentId: attachTo };
    }
    case EVENT_KIND.ToolStart: {
      let messagesForTool = messages;
      let attachTo = targetAgentId;
      if (!attachTo) {
        const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        messagesForTool = [...messages, { id, role: 'agent', text: '', cardIds: [], ...compat }];
        attachTo = id;
      }
      const toolEvent = event as StreamEvent & {
        tool?: unknown;
        name?: unknown;
        toolCallId?: unknown;
        id?: unknown;
      };
      const tool =
        typeof toolEvent.tool === 'string'
          ? toolEvent.tool
          : typeof toolEvent.name === 'string'
          ? toolEvent.name
          : 'unknown';
      const callId =
        typeof toolEvent.toolCallId === 'string'
          ? toolEvent.toolCallId
          : typeof toolEvent.id === 'string'
          ? toolEvent.id
          : `call_${event.seq ?? Math.random().toString(36).slice(2, 8)}`;
      const entry: ToolStripEntry = {
        callId,
        tool,
        phase: 'pending',
        summary: `调用中 · ${tool}`,
        key: `${callId}:start`,
      };
      const updated = messagesForTool.map((m) =>
        m.id === attachTo ? { ...m, toolStrips: [...(m.toolStrips ?? []), entry] } : m,
      );
      return { messages: updated, currentAgentId: attachTo };
    }
    case EVENT_KIND.ToolResult: {
      if (!targetAgentId) return { messages, currentAgentId };
      const result = 'result' in event && event.result && typeof event.result === 'object' ? event.result as Record<string, unknown> : {};
      const rows = typeof result['rows'] === 'number' ? result['rows'] : 42;
      const duration = typeof result['durationMs'] === 'number' ? result['durationMs'] : 348;
      const toolEvent = event as StreamEvent & { toolCallId?: unknown; id?: unknown; tool?: unknown };
      const callId =
        typeof toolEvent.toolCallId === 'string'
          ? toolEvent.toolCallId
          : typeof toolEvent.id === 'string'
          ? toolEvent.id
          : null;
      const tool = typeof toolEvent.tool === 'string' ? toolEvent.tool : 'tool';
      const detail = JSON.stringify(result, null, 2);
      const updated = messages.map((m) => {
        if (m.id !== targetAgentId) return m;
        const existing = m.toolStrips ?? [];
        // If we have the matching pending strip, upgrade it in place so the
        // UI collapses to a single row per call rather than one per phase.
        let replaced = false;
        const nextStrips = existing.map((s): ToolStripEntry => {
          if (!replaced && callId && s.callId === callId && s.phase === 'pending') {
            replaced = true;
            return {
              ...s,
              phase: 'done',
              summary: `已完成 · ${s.tool} · ${rows} 条 · ${duration} ms`,
              key: `${s.callId}:done`,
              rows,
              durationMs: duration,
              detail,
            };
          }
          return s;
        });
        if (!replaced) {
          nextStrips.push({
            callId: callId ?? `call_${event.seq ?? Math.random().toString(36).slice(2, 8)}`,
            tool,
            phase: 'done',
            summary: `已完成 · ${tool} · ${rows} 条 · ${duration} ms`,
            key: `${callId ?? event.seq ?? Math.random()}:done`,
            rows,
            durationMs: duration,
            detail,
          });
        }
        return { ...m, toolStrips: nextStrips };
      });
      return { messages: updated, currentAgentId: targetAgentId };
    }
    case EVENT_KIND.UiPatch:
    case EVENT_KIND.UiDone: {
      return { messages, currentAgentId };
    }
    case EVENT_KIND.SessionClose: {
      return { messages, currentAgentId: null };
    }
    default:
      return { messages, currentAgentId };
  }
}

function readCompat(event: StreamEvent): { turnId?: string; traceId?: string } {
  const e = event as StreamEvent & { turnId?: string; traceId?: string };
  const out: { turnId?: string; traceId?: string } = {};
  if (typeof e.turnId === 'string') out.turnId = e.turnId;
  if (typeof e.traceId === 'string') out.traceId = e.traceId;
  return out;
}

function applyCompat(msg: Message, compat: { turnId?: string; traceId?: string }): Partial<Message> {
  const patch: Partial<Message> = {};
  if (!msg.turnId && compat.turnId) patch.turnId = compat.turnId;
  if (!msg.traceId && compat.traceId) patch.traceId = compat.traceId;
  return patch;
}

export interface AppInternals {
  session: ChatSession;
}

/** Per-conversation local snapshot so switching sidebar entries preserves work. */
interface ConvSnapshot {
  messages: Message[];
  streamEvents: StreamEvent[];
  cards: CardNode[];
  sessionId: string;
  turnCount: number;
}

type OutboundEvent =
  | { direction: 'in'; event: StreamEvent }
  | { direction: 'out'; message: { name: string; cardId?: string; payload: unknown; ts: string } };

function statusFromTransport(state: TransportState): ConnectionStatus {
  if (state === 'idle') return 'idle';
  if (state === 'connecting' || state === 'reconnecting') return 'connecting';
  if (state === 'open') return 'connected';
  if (state === 'closed') return 'closed';
  return 'error';
}

function generateSessionId(): string {
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * A02-31 · Build the pre-seeded transcript for a named starter conversation.
 * Returns an empty array for ad-hoc / unseeded conversation ids.
 */
function buildSeedMessages(convId: string): Message[] {
  const conv = conversationGroups.flatMap((g) => g.items).find((c) => c.id === convId);
  const seed = conv?.seed;
  if (!seed || seed.length === 0) return [];
  return seed.map((m, i) => ({
    id: `seed_${convId}_${i}`,
    role: m.role,
    text: m.text,
    cardIds: [],
  }));
}

export default function App() {
  const gatewayUrl =
    // Allow ad-hoc override via `?gateway=ws://host:port/flux` for local
    // multi-gateway debugging without editing env files.
    (typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('gateway') ?? undefined
      : undefined) ??
    (import.meta.env['VITE_GATEWAY_URL'] as string | undefined) ??
    'ws://127.0.0.1:8787/flux';
  // Sibling HTTP URL for gateway REST APIs (A02-15 conversation persistence).
  const gatewayHttp = gatewayUrl.replace(/^ws/, 'http').replace(/\/flux(\?.*)?$/, '');

  // Sidebar's initial active entry and the internal snapshot key must agree,
  // otherwise per-conv snapshots are stored under `__default__` while the UI
  // thinks the user is on `c1`, and coming back loses the CardTree.
  const [convId, setConvId] = useState('c1');
  const [session, setSession] = useState<ChatSession>(() => createChatSession());
  const [sessionId, setSessionId] = useState<string>(() => generateSessionId());
  const [transport, setTransport] = useState<FluxUITransport | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  // A02-31 · Initial open conversation (c1) should also show its seeded
  //   transcript rather than the empty-state, matching the sidebar title.
  useEffect(() => {
    if (messagesRef.current.length > 0) return;
    const seeded = buildSeedMessages('c1');
    if (seeded.length === 0) return;
    messagesRef.current = seeded;
    setMessages(seeded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [streamEvents, setStreamEvents] = useState<StreamEvent[]>([]);
  const [outbound, setOutbound] = useState<
    Array<{ name: string; cardId?: string; payload: unknown; ts: string }>
  >([]);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [input, setInput] = useState('');
  const [activeConvId, setActiveConvId] = useState('c1');
  // CHAT-36 · Conversations the user creates via "+ 新建对话" are not part of
  // the static seed list. Track them here so they actually appear in the
  // sidebar (under a "当前会话" group), can be switched back to, and stay
  // highlighted — previously "新建对话" cleared the view but left the new
  // conversation invisible and unreachable.
  const [localConvs, setLocalConvs] = useState<
    Array<{ id: string; icon: string; title: string }>
  >([]);
  const [turnCount, setTurnCount] = useState(0);
  const [lastEnvelopeMeta, setLastEnvelopeMeta] = useState<{ turnId?: string; traceId?: string }>({});
  const [composerHint, setComposerHint] = useState<string | null>(null);
  // v02+ · which tool-strips are expanded to show their raw result payload.
  const [expandedTools, setExpandedTools] = useState<Set<string>>(() => new Set());
  const toggleToolStrip = (callId: string): void => {
    setExpandedTools((prev) => {
      const next = new Set(prev);
      if (next.has(callId)) next.delete(callId);
      else next.add(callId);
      return next;
    });
  };
  const currentAgentRef = useRef<string | null>(null);
  const snapshotsRef = useRef<Map<string, ConvSnapshot>>(new Map());
  const messagesRef = useRef<Message[]>([]);
  const composerRef = useRef<HTMLInputElement | null>(null);

  // CHAT-01 · Global keyboard shortcuts:
  //   Cmd/Ctrl+K → focus composer
  //   Cmd/Ctrl+↑ → recall last user prompt into the composer
  //   Cmd/Ctrl+Enter (also inside composer) → send current input
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        composerRef.current?.focus();
        composerRef.current?.select();
        return;
      }
      if (mod && e.key === 'ArrowUp') {
        e.preventDefault();
        const lastUser = [...messagesRef.current].reverse().find((m) => m.role === 'user');
        if (lastUser) {
          setInput(lastUser.text);
          composerRef.current?.focus();
        }
        return;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const activeConv = useMemo(
    () =>
      conversationGroups.flatMap((g) => g.items).find((c) => c.id === activeConvId) ??
      localConvs.find((c) => c.id === activeConvId),
    [activeConvId, localConvs],
  );

  // A02-15 · Persist the current conversation history to gateway with a
  // small debounce. Restores are best-effort — offline gateway is fine.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (messages.length === 0) return;
    const handle = window.setTimeout(() => {
      const body = {
        id: convId,
        title: activeConv?.title ?? '未命名对话',
        messages: messages.map((m) => ({
          role: m.role === 'agent' ? 'assistant' : 'user',
          text: m.text ?? '',
          at: new Date().toISOString(),
        })),
      };
      void fetch(`${gatewayHttp}/conversations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(() => {});
    }, 800);
    return () => window.clearTimeout(handle);
  }, [messages, convId, activeConv, gatewayHttp]);

  // ==== Transport wiring ====
  useEffect(() => {
    const t = new FluxUITransport({
      url: gatewayUrl,
      sessionId,
      wsFactory: (u) => new WebSocket(u) as unknown as never,
      onEvent: () => {
        /* replaced by FluxUIProvider.setEventSink; kept as no-op init. */
      },
      onStateChange: (state) => setStatus(statusFromTransport(state)),
      onError: () => setStatus('error'),
    });
    setTransport(t);
    t.open();
    return () => {
      t.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, gatewayUrl, session]);

  // Composite event sink installed *after* FluxUIProvider hooks its own.
  // We wrap the provider-installed dispatcher so we also update stream log,
  // ingest text/tool events into message bubbles, and track envelope meta.
  useEffect(() => {
    if (!transport) return;
    const providerSink = transport.setEventSink((event) => {
      // 1. Dispatch to CardTree via the app's dispatcher.
      session.dispatcher.dispatch(event);
      // 2. Update stream log.
      setStreamEvents((prev) => [event, ...prev].slice(0, 32));
      // 3. Update Inspector envelope meta.
      const compat = readCompat(event);
      if (compat.turnId || compat.traceId) setLastEnvelopeMeta(compat);
      // 4. Ingest into message bubbles.
      const prev = messagesRef.current;
      const result = ingestEventBubbles(prev, currentAgentRef.current, event);
      currentAgentRef.current = result.currentAgentId;
      messagesRef.current = result.messages;
      setMessages(result.messages);
    });
    return () => {
      transport.setEventSink(providerSink);
    };
  }, [transport, session]);

  // Send prompt as agent.event(user.message)
  const send = (text: string): void => {
    const trimmed = text.trim();
    if (!trimmed) {
      // Give the user visible feedback even when they hit "发送" on an
      // empty composer. Otherwise the button appears dead.
      setComposerHint('请输入消息内容后再发送');
      window.setTimeout(() => setComposerHint(null), 1600);
      return;
    }
    const nextMessages: Message[] = [
      ...messagesRef.current,
      { id: `u_${Date.now()}`, role: 'user', text: trimmed, cardIds: [] },
    ];
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    setInput('');
    setTurnCount((n) => n + 1);
    const ts = new Date().toISOString();
    setOutbound((prev) =>
      [{ name: 'user.message', payload: { text: trimmed }, ts }, ...prev].slice(0, 32),
    );
    // If the transport isn't open yet, retry on next tick.
    if (!transport) return;
    const trySend = (attempt = 0): void => {
      if (transport.currentState === 'open') {
        transport.sendAgentEvent('user.message', { text: trimmed });
        return;
      }
      if (attempt > 30) return; // ~3s
      setTimeout(() => trySend(attempt + 1), 100);
    };
    trySend();
  };

  const emitAgentEvent = (
    name: string,
    payload: Record<string, unknown>,
    cardId?: string,
  ): void => {
    if (!transport) return;
    transport.sendAgentEvent(name, payload, cardId);
    const ts = new Date().toISOString();
    const entry: { name: string; cardId?: string; payload: unknown; ts: string } = {
      name,
      payload,
      ts,
      ...(cardId ? { cardId } : {}),
    };
    setOutbound((prev) => [entry, ...prev].slice(0, 32));
  };

  const startNewConversation = (nextConvId?: string): void => {
    // Persist current conv state.
    const current: ConvSnapshot = {
      messages: messagesRef.current,
      streamEvents,
      cards: session.tree.snapshotCards(),
      sessionId,
      turnCount,
    };
    snapshotsRef.current.set(convId, current);

    if (transport) transport.close();
    const nextId = nextConvId ?? `conv_${Date.now().toString(36)}`;
    const restored = snapshotsRef.current.get(nextId);

    // Register brand-new (user-initiated) conversations in the sidebar. A
    // switch to an existing seed / local conv passes an explicit id, so we
    // only register when the caller asked for a fresh one.
    if (!nextConvId) {
      const isKnown =
        conversationGroups.some((g) => g.items.some((c) => c.id === nextId)) ||
        localConvs.some((c) => c.id === nextId);
      if (!isKnown) {
        const ordinal = localConvs.length + 1;
        setLocalConvs((prev) => [
          { id: nextId, icon: '💬', title: `新对话 ${ordinal}` },
          ...prev,
        ]);
      }
    }

    const nextSession = createChatSession();
    if (restored) {
      nextSession.tree.restore(restored.cards);
    }
    setSession(nextSession);
    setSessionId(restored?.sessionId ?? generateSessionId());
    const restoredMessages = restored?.messages ?? [];
    messagesRef.current = restoredMessages;
    setMessages(restoredMessages);
    setStreamEvents(restored?.streamEvents ?? []);
    setTurnCount(restored?.turnCount ?? 0);
    setOutbound([]);
    setLastEnvelopeMeta({});
    currentAgentRef.current = null;
    setConvId(nextId);
    // Keep the sidebar highlight in sync for the "+ 新建对话" path too, so the
    // freshly created conversation shows as active instead of leaving the
    // stale previous selection highlighted.
    setActiveConvId(nextId);
    // A02-31 · Seed named starter conversations with a transcript that
    // matches their title, so clicking e.g. "我的待审批 (3)" opens with
    // relevant content instead of the empty-state placeholder. Applies
    // only when there's no local snapshot; a gateway fetch with real
    // history can still override it below.
    if (!restored) {
      const seededMessages = buildSeedMessages(nextId);
      if (seededMessages.length > 0) {
        messagesRef.current = seededMessages;
        setMessages(seededMessages);
      }
    }
    // A02-15 · If no local snapshot exists, fall back to the gateway's
    // persisted conversation history so switching devices / tabs feels
    // continuous. Best-effort; offline gateway keeps the client working.
    if (!restored) {
      void fetch(`${gatewayHttp}/conversations/${encodeURIComponent(nextId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !data.item) return;
          const remote = data.item as {
            messages?: Array<{ role: 'user' | 'assistant'; text: string; at: string }>;
          };
          if (!remote.messages || remote.messages.length === 0) return;
          const rehydrated: Message[] = remote.messages.map((m, i) => ({
            id: `hist_${i}`,
            role: m.role === 'assistant' ? 'agent' : 'user',
            text: m.text,
            cardIds: [],
          }));
          messagesRef.current = rehydrated;
          setMessages(rehydrated);
        })
        .catch(() => {});
    }
  };

  // Bind sidebar switching to the same lifecycle.
  useEffect(() => {
    // No-op initial; user-driven switches call handleSelectConv below.
  }, []);

  const handleSelectConv = (id: string): void => {
    setActiveConvId(id);
    if (id !== convId) startNewConversation(id);
  };

  const latestEvent = streamEvents[0];
  const activeCard = session.tree.list().at(-1);
  const uiTree = session.tree.list();
  const statusLabel =
    status === 'idle' || status === 'error'
      ? status
      : status === 'connected'
        ? '已连接'
        : '连接中';

  const streamLog =
    streamEvents.length === 0 && outbound.length === 0 ? (
      <div>seq: idle</div>
    ) : (
      <>
        {outbound.map((o, index) => (
          <div key={`out-${o.ts}-${index}`} data-testid={`outbound-${o.name}`}>
            <span className="seq">↑</span> agent.event · {o.name}
            {o.cardId ? ` · ${o.cardId}` : ''}
          </div>
        ))}
        {streamEvents.map((event) => (
          <div key={`${event.seq}-${event.kind}`}>
            <span className="seq">#{event.seq}</span> {event.kind}
          </div>
        ))}
      </>
    );

  return (
    <FluxUIProvider
      tree={session.tree}
      dispatcher={session.dispatcher}
      components={session.components}
      {...(transport ? { transport } : {})}
    >
      <ThreeColumnShell
        left={
          <aside className="chat-side">
            <div className="side-head">
              <div className="brand-mark">HF</div>
              <div className="brand-name">Hermes-Flux</div>
            </div>
            <button
              type="button"
              className="new-chat"
              data-testid="new-conversation"
              onClick={() => startNewConversation()}
            >
              + 新建对话
            </button>
            <div className="side-list">
              {localConvs.length > 0 ? (
                <div>
                  <div className="side-group-title">当前会话</div>
                  {localConvs.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      className={`conv${activeConvId === conv.id ? ' active' : ''}`}
                      data-testid={`conv-${conv.id}`}
                      aria-pressed={activeConvId === conv.id}
                      onClick={() => handleSelectConv(conv.id)}
                    >
                      <span className="icon">{conv.icon}</span>
                      {conv.title}
                    </button>
                  ))}
                </div>
              ) : null}
              {conversationGroups.map((group) => (
                <div key={group.title}>
                  <div className="side-group-title">{group.title}</div>
                  {group.items.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      className={`conv${activeConvId === conv.id ? ' active' : ''}`}
                      data-testid={`conv-${conv.id}`}
                      aria-pressed={activeConvId === conv.id}
                      onClick={() => handleSelectConv(conv.id)}
                    >
                      <span className="icon">{conv.icon}</span>
                      {conv.title}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="side-foot">
              <div className="avatar">A</div>
              <div>
                <b>Admin</b>
                <small>platform = flux_ui</small>
              </div>
            </div>
          </aside>
        }
        center={
          <section className="chat-main">
            <header className="chat-header">
              <div>
                <h1>{activeConv ? `${activeConv.icon} ${activeConv.title}` : '销售经营助手'}</h1>
                <small>markdown/card 混排 · WebSocket 流式响应 · 卡片交互</small>
              </div>
              <div className="head-tag">
                <span className="tag tag-gray">flux-ui.stream.v1</span>
                <span className="tag tag-gray" data-testid="tag-turn">
                  turn {turnCount}
                </span>
                <span className={`chat-status ${status}`} data-testid="chat-status">
                  {statusLabel}
                </span>
              </div>
            </header>
            <main className="chat-body" data-testid="chat-body">
              {messages.length === 0 ? (
                <div className="empty-chat">
                  <div className="brand-mark">HF</div>
                  <h2>让 Hermes 输出受控业务 UI</h2>
                  <p>试试销售看板、订单趋势或经营复盘，右侧会同步展示 StreamEvent 和 DSL。</p>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={m.role === 'user' ? 'msg user' : 'msg ai'} data-testid={`msg-${m.id}`}>
                    {m.role === 'agent' ? (
                      <div className="who">
                        <span className="mini-mark">HF</span> Hermes-Flux
                        {m.turnId ? <small className="turn-hint"> · {m.turnId}</small> : null}
                      </div>
                    ) : null}
                    {m.toolStrips?.map((strip) => {
                      const expandable = strip.phase !== 'pending' && !!strip.detail;
                      const expanded = expandedTools.has(strip.callId);
                      const Tag = expandable ? 'button' : 'div';
                      return (
                        <div key={strip.key} className="tool-strip-wrap">
                          <Tag
                            type={expandable ? 'button' : undefined}
                            className={`tool-strip tool-strip--${strip.phase}${
                              expandable ? ' tool-strip--expandable' : ''
                            }${expanded ? ' tool-strip--open' : ''}`}
                            data-testid={`tool-strip-${strip.callId}`}
                            aria-expanded={expandable ? expanded : undefined}
                            onClick={expandable ? () => toggleToolStrip(strip.callId) : undefined}
                          >
                            <span className="tool-strip__icon" aria-hidden>
                              {strip.phase === 'pending' ? '🔧' : strip.phase === 'done' ? '✅' : '⚠️'}
                            </span>
                            <span className="tool-strip__label">
                              <b>{strip.tool}</b>
                              <small>{strip.summary}</small>
                            </span>
                            {strip.phase === 'pending' ? (
                              <span className="tool-strip__spinner" aria-hidden />
                            ) : expandable ? (
                              <span className="tool-strip__chevron" aria-hidden>
                                {expanded ? '▾' : '▸'}
                              </span>
                            ) : null}
                          </Tag>
                          {expandable && expanded ? (
                            <div
                              className="tool-strip__detail"
                              data-testid={`tool-strip-detail-${strip.callId}`}
                            >
                              <div className="tool-strip__detail-meta">
                                <span>rows · {strip.rows ?? '—'}</span>
                                <span>duration · {strip.durationMs ?? '—'} ms</span>
                                <span>call · {strip.callId}</span>
                              </div>
                              <pre>{strip.detail}</pre>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                    <div className="bubble-text">{m.text}</div>
                    {m.cardIds.length > 0 && (
                      <ChatCardStack cardIds={m.cardIds} onEmit={emitAgentEvent} />
                    )}
                  </div>
                ))
              )}
            </main>
            <footer className="chat-input">
              <div className="suggest">
                {['给我看本周销售数据', '生成完整报表', '分析最近订单'].map((prompt) => (
                  <button
                    key={prompt}
                    className="suggest-chip"
                    type="button"
                    onClick={() => send(prompt)}
                    data-testid={`suggest-${prompt}`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="composer">
                <input
                  value={input}
                  placeholder="试试：给我看本周销售数据"
                  ref={composerRef}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter or Cmd/Ctrl+Enter → send
                    if (e.key === 'Enter') {
                      send(input);
                      return;
                    }
                    // ArrowUp on empty composer recalls the most recent
                    // user prompt for quick re-send/edit.
                    if (e.key === 'ArrowUp' && input.length === 0) {
                      const lastUser = [...messagesRef.current].reverse().find((m) => m.role === 'user');
                      if (lastUser) {
                        e.preventDefault();
                        setInput(lastUser.text);
                      }
                    }
                  }}
                  data-testid="chat-input"
                />
                <button type="button" onClick={() => send(input)} data-testid="chat-send">
                  发送
                </button>
              </div>
              <p className="composer-hint">Enter 发送 · ↑ 召回上条 · ⌘K 聚焦输入 · ⌘↑ 全局召回 · Agent 仅输出 UI DSL</p>
              {composerHint ? (
                <p className="composer-hint" data-testid="composer-hint" style={{ color: '#B8382E' }}>
                  {composerHint}
                </p>
              ) : null}
            </footer>
          </section>
        }
        right={
          <InspectorPanel
            title="Flux Inspector"
            defaultTabId="tree"
            tabs={[
              {
                id: 'tree',
                label: 'UI Tree',
                content: (
                  <pre>{uiTree.length > 0 ? JSON.stringify(uiTree, null, 2) : '暂无 UI Tree 节点'}</pre>
                ),
              },
              {
                id: 'stream',
                label: 'Stream',
                content: (
                  <pre>
                    {latestEvent ? JSON.stringify(latestEvent, null, 2) : '等待 WebSocket 事件...'}
                  </pre>
                ),
              },
              {
                id: 'runtime',
                label: 'Runtime',
                content: (
                  <pre>
                    {JSON.stringify(
                      {
                        sessionId,
                        convId,
                        turnCount,
                        turnId: lastEnvelopeMeta.turnId ?? null,
                        traceId: lastEnvelopeMeta.traceId ?? null,
                        connection: status,
                        activeCardId: activeCard?.id ?? null,
                        cardCount: uiTree.length,
                        outboundCount: outbound.length,
                      },
                      null,
                      2,
                    )}
                  </pre>
                ),
              },
              {
                id: 'registry',
                label: 'Registry',
                content: (
                  <pre>
                    {JSON.stringify(
                      registryComponents.map((c) => ({
                        id: c.id,
                        versionRange: c.version,
                        resolvedVersion: c.resolvedVersion,
                        status: c.status,
                      })),
                      null,
                      2,
                    )}
                  </pre>
                ),
              },
            ]}
            streamLog={streamLog}
          />
        }
      />
    </FluxUIProvider>
  );
}

/**
 * Card stack rendered inside a chat bubble. Every card gets a FluxCardShell
 * with the real FluxUICard content + drilldown/export buttons that fire
 * `agent.event` back through the transport.
 */
function ChatCardStack({
  cardIds,
  onEmit,
}: {
  cardIds: string[];
  onEmit: (name: string, payload: Record<string, unknown>, cardId?: string) => void;
}): JSX.Element {
  return (
    <div className="cards-row" data-testid="chat-cards">
      {cardIds.map((id) => (
        <ChatCard key={id} cardId={id} onEmit={onEmit} />
      ))}
    </div>
  );
}

function ChatCard({
  cardId,
  onEmit,
}: {
  cardId: string;
  onEmit: (name: string, payload: Record<string, unknown>, cardId?: string) => void;
}): JSX.Element | null {
  const card = useFluxCard(cardId);
  useCardRuntime(cardId); // ensures runtime context exists for embedded components
  if (!card) return null;
  const title = deriveCardTitle(card);
  return (
    <FluxCardShell
      title={title}
      source={card.component}
      actions={
        <>
          <button
            type="button"
            className="fc-btn primary"
            data-testid={`card-drilldown-${cardId}`}
            onClick={() => onEmit('drilldown', { cardId, component: card.component }, cardId)}
          >
            查看明细
          </button>
          <button
            type="button"
            className="fc-btn"
            data-testid={`card-export-${cardId}`}
            onClick={() => onEmit('export', { cardId, component: card.component }, cardId)}
          >
            导出报表
          </button>
        </>
      }
    >
      <FluxUIRenderer filter={(c) => c.id === cardId} />
    </FluxCardShell>
  );
}

function deriveCardTitle(card: CardNode): string {
  const props = card.props as { title?: unknown };
  if (typeof props.title === 'string' && props.title.length > 0) return props.title;
  const short = card.component.split('@')[0] ?? card.component;
  return short;
}
