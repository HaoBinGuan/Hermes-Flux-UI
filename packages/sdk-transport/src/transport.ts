/**
 * FluxUITransport · WebSocket transport for flux-ui-stream.v1.
 *
 * Responsibilities:
 *   - Open + reconnect (exponential backoff + jitter)
 *   - Parse + validate every incoming frame via @hermes-flux/protocol
 *   - Track seq; detect gaps → send client.resume
 *   - Drop duplicates during replay
 *   - Batch ack every N events / T ms
 *   - Emit typed StreamEvent to consumer
 *
 * Deliberately does NOT know about React or DOM patching — that's sdk-runtime.
 */
import {
  CLIENT_KIND,
  decodeServerEnvelope,
  encodeClientMessage,
  parseFrame,
  serializeClientEnvelope,
  type ClientMessage,
  type StreamEvent,
} from '@hermes-flux/protocol';
import { DEFAULT_BACKOFF, computeBackoff } from './backoff.js';
import { SeqTracker } from './seq-tracker.js';
import { WS_STATE, type TransportOptions, type TransportState, type WSLike, type WSFactory } from './types.js';

interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const DEFAULT_TIMERS: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms) as unknown,
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export class FluxUITransport {
  private readonly opts: {
    url: string;
    wsFactory: WSFactory;
    sessionId: string;
    backoff: NonNullable<TransportOptions['backoff']>;
    ackEvery: number;
    ackFlushMs: number;
    idleTimeoutMs: number;
    maxRetries: number;
    onEvent: (e: StreamEvent) => void;
    onOpen?: () => void;
    onClose?: (reason: string) => void;
    onError?: (err: Error) => void;
    onStateChange?: (s: TransportState) => void;
  };
  private readonly seq = new SeqTracker();
  private ws: WSLike | null = null;
  private state: TransportState = 'idle';
  private attempt = 0;
  private closedByUser = false;
  private ackPending = 0;
  private ackFlushHandle: unknown = null;
  private idleHandle: unknown = null;
  private reconnectHandle: unknown = null;
  private readonly timers: Timers;
  /** Deterministic rand for tests. */
  private readonly rand: () => number;

  constructor(options: TransportOptions, timers: Timers = DEFAULT_TIMERS, rand: () => number = Math.random) {
    this.opts = {
      url: options.url,
      wsFactory: options.wsFactory,
      sessionId: options.sessionId ?? generateSessionId(),
      backoff: options.backoff ?? DEFAULT_BACKOFF,
      ackEvery: options.ackEvery ?? 8,
      ackFlushMs: options.ackFlushMs ?? 2000,
      idleTimeoutMs: options.idleTimeoutMs ?? 45000,
      maxRetries: options.maxRetries ?? Number.POSITIVE_INFINITY,
      onEvent: options.onEvent,
      ...(options.onOpen ? { onOpen: options.onOpen } : {}),
      ...(options.onClose ? { onClose: options.onClose } : {}),
      ...(options.onError ? { onError: options.onError } : {}),
      ...(options.onStateChange ? { onStateChange: options.onStateChange } : {}),
    };
    this.timers = timers;
    this.rand = rand;
  }

  get currentState(): TransportState {
    return this.state;
  }

  get sessionId(): string {
    return this.opts.sessionId;
  }

  get lastSeq(): number {
    return this.seq.last;
  }

  open(): void {
    if (this.state === 'open' || this.state === 'connecting') return;
    this.closedByUser = false;
    this.setState('connecting');
    this.doOpen();
  }

  private doOpen(): void {
    try {
      const ws = this.opts.wsFactory(this.opts.url);
      this.ws = ws;
      ws.onopen = (): void => {
        this.handleOpen();
      };
      ws.onmessage = (ev: { data: unknown }): void => {
        this.handleMessage(ev.data);
      };
      ws.onerror = (ev: unknown): void => {
        this.handleError(new Error(`WebSocket error${describeEv(ev)}`));
      };
      ws.onclose = (ev: { code?: number; reason?: string }): void => {
        this.handleClose(ev?.reason ?? 'closed', ev?.code);
      };
    } catch (e: unknown) {
      this.handleError(e instanceof Error ? e : new Error(String(e)));
      this.scheduleReconnect();
    }
  }

  private handleOpen(): void {
    this.setState('open');
    // On reconnect, request resume from lastSeq if we've processed anything.
    if (this.seq.last >= 0) {
      this.sendClient({
        kind: CLIENT_KIND.Resume,
        sessionId: this.opts.sessionId,
        lastSeq: this.seq.last,
      });
    }
    this.scheduleIdleTimeout();
    this.opts.onOpen?.();
  }

  private markStableConnection(): void {
    // Called after a successful message; reset retry counter.
    this.attempt = 0;
  }

  private handleMessage(data: unknown): void {
    this.scheduleIdleTimeout();
    let text: string;
    if (typeof data === 'string') text = data;
    else if (data instanceof ArrayBuffer) text = new TextDecoder().decode(data);
    else if (typeof (data as { toString?: () => string })?.toString === 'function') text = String(data);
    else return;

    let raw: unknown;
    try {
      raw = parseFrame(text);
    } catch (e: unknown) {
      this.opts.onError?.(e instanceof Error ? e : new Error(String(e)));
      return;
    }

    let event: StreamEvent;
    try {
      event = decodeServerEnvelope(raw).event;
    } catch (e: unknown) {
      this.opts.onError?.(e instanceof Error ? e : new Error(String(e)));
      return;
    }

    const decision = this.seq.observe(event.seq);
    if (decision.action === 'duplicate') return;
    if (decision.action === 'gap') {
      this.sendClient({
        kind: CLIENT_KIND.Resume,
        sessionId: this.opts.sessionId,
        lastSeq: this.seq.last,
      });
      return;
    }
        this.opts.onEvent(event);
    this.markStableConnection();
    this.ackPending += 1;
    if (this.ackPending >= this.opts.ackEvery) this.flushAck();
    else this.scheduleAckFlush();
  }

  /**
   * Replace the event sink. Returns the previous sink so callers can
   * restore it (React provider uses this on unmount).
   */
  setEventSink(next: (e: StreamEvent) => void): (e: StreamEvent) => void {
    const prev = this.opts.onEvent;
    this.opts.onEvent = next;
    return prev;
  }

  private handleError(err: Error): void {
    this.opts.onError?.(err);
  }

  private handleClose(reason: string, code?: number): void {
    this.clearIdleTimeout();
    this.clearAckFlush();
    this.ws = null;
    if (this.closedByUser) {
      this.setState('closed');
      this.opts.onClose?.(reason);
      return;
    }
    this.opts.onClose?.(reason || `code=${code ?? 'unknown'}`);
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.closedByUser) return;
    this.attempt += 1;
    if (this.attempt > this.opts.maxRetries) {
      this.setState('failed');
      return;
    }
    this.setState('reconnecting');
    const delay = computeBackoff(this.attempt - 1, this.opts.backoff, this.rand);
    this.reconnectHandle = this.timers.setTimeout(() => {
      this.reconnectHandle = null;
      this.doOpen();
    }, delay);
  }

  private scheduleIdleTimeout(): void {
    this.clearIdleTimeout();
    this.idleHandle = this.timers.setTimeout(() => {
      this.idleHandle = null;
      this.opts.onError?.(new Error('idle-timeout'));
      // Forcibly close; onclose will schedule reconnect.
      this.ws?.close(4000, 'idle-timeout');
    }, this.opts.idleTimeoutMs);
  }

  private clearIdleTimeout(): void {
    if (this.idleHandle) {
      this.timers.clearTimeout(this.idleHandle);
      this.idleHandle = null;
    }
  }

  private scheduleAckFlush(): void {
    if (this.ackFlushHandle) return;
    this.ackFlushHandle = this.timers.setTimeout(() => {
      this.ackFlushHandle = null;
      this.flushAck();
    }, this.opts.ackFlushMs);
  }

  private clearAckFlush(): void {
    if (this.ackFlushHandle) {
      this.timers.clearTimeout(this.ackFlushHandle);
      this.ackFlushHandle = null;
    }
  }

  private flushAck(): void {
    this.clearAckFlush();
    if (this.ackPending === 0 || this.seq.last < 0) return;
    this.sendClient({ kind: CLIENT_KIND.Ack, sessionId: this.opts.sessionId, seq: this.seq.last });
    this.ackPending = 0;
  }

  /** Send an agent event from a Card (drilldown, submit, etc.) */
  sendAgentEvent(name: string, payload: Record<string, unknown> = {}, cardId?: string): void {
    this.sendClient({
      kind: CLIENT_KIND.AgentEvent,
      sessionId: this.opts.sessionId,
      ...(cardId ? { id: cardId } : {}),
      name,
      payload,
    });
  }

  cancel(): void {
    this.sendClient({ kind: CLIENT_KIND.Cancel, sessionId: this.opts.sessionId });
  }

  private sendClient(msg: ClientMessage): void {
    if (!this.ws || this.ws.readyState !== WS_STATE.OPEN) return;
    const env = encodeClientMessage(msg);
    try {
      this.ws.send(serializeClientEnvelope(env));
    } catch (e: unknown) {
      this.opts.onError?.(e instanceof Error ? e : new Error(String(e)));
    }
  }

  close(): void {
    this.closedByUser = true;
    this.clearIdleTimeout();
    this.clearAckFlush();
    if (this.reconnectHandle) {
      this.timers.clearTimeout(this.reconnectHandle);
      this.reconnectHandle = null;
    }
    this.ws?.close(1000, 'client-close');
    this.setState('closed');
  }

  private setState(s: TransportState): void {
    if (this.state === s) return;
    this.state = s;
    this.opts.onStateChange?.(s);
  }
}

function generateSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `sess_${ts}_${rand}`;
}

function describeEv(ev: unknown): string {
  if (ev && typeof ev === 'object' && 'message' in ev) return `: ${String((ev as { message: unknown }).message)}`;
  return '';
}
