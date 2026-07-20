import {
  CLIENT_KIND,
  EVENT_KIND,
  encodeServerEvent,
  parseFrame,
  type ClientMessage,
  type StreamEvent,
} from '@hermes-flux/protocol';

export type EmitInput<E extends StreamEvent = StreamEvent> = E extends unknown
  ? Omit<E, 'seq' | 'ts'> & { seq?: number; ts?: string }
  : never;

export interface SessionSink {
  send(payload: string): void;
  close(code?: number, reason?: string): void;
}

/**
 * AgentSession represents one live stream to one client. Server code
 * calls emit() to push events; the session automatically:
 *   - Assigns monotonic seq numbers
 *   - Buffers recent events for resume()
 *   - Suppresses events already acked
 */
export class AgentSession {
  private seq = 0;
  private ackedSeq = -1;
  private buffer: StreamEvent[] = [];
  readonly bufferCap: number;
  private cancelled = false;
  private closed = false;

  constructor(
    readonly sessionId: string,
    private sink: SessionSink,
    opts: { bufferCap?: number } = {},
  ) {
    this.bufferCap = opts.bufferCap ?? 128;
  }

  get isCancelled(): boolean {
    return this.cancelled;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  get nextSeq(): number {
    return this.seq;
  }

  /** Emit a StreamEvent (seq/ts auto-filled if missing). */
  emit(event: EmitInput): StreamEvent {
    if (this.closed) throw new Error('session is closed');
    const finalized = {
      ...(event as Record<string, unknown>),
      seq: (event as { seq?: number }).seq ?? this.seq++,
      ts: (event as { ts?: string }).ts ?? new Date().toISOString(),
    } as unknown as StreamEvent;
    this.buffer.push(finalized);
    if (this.buffer.length > this.bufferCap) this.buffer.shift();
    this.sink.send(JSON.stringify(encodeServerEvent(finalized)));
    return finalized;
  }

  /** Process a raw text frame from client. Returns parsed message or null. */
  handleClientRaw(raw: string): ClientMessage | null {
    try {
      const parsed = parseFrame(raw) as { stream?: string; message?: ClientMessage };
      if (parsed.stream !== 'client-to-server' || !parsed.message) return null;
      return this.handleClient(parsed.message);
    } catch {
      return null;
    }
  }

  /** Process a client message. */
  handleClient(msg: ClientMessage): ClientMessage {
    switch (msg.kind) {
      case CLIENT_KIND.Ack:
        if (msg.seq > this.ackedSeq) this.ackedSeq = msg.seq;
        // Purge acked events from buffer.
        this.buffer = this.buffer.filter((e) => e.seq > this.ackedSeq);
        return msg;
      case CLIENT_KIND.Resume:
        for (const e of this.buffer.filter((ev) => ev.seq > msg.lastSeq)) {
          this.sink.send(JSON.stringify(encodeServerEvent(e)));
        }
        return msg;
      case CLIENT_KIND.Cancel:
        this.cancelled = true;
        return msg;
      case CLIENT_KIND.AgentEvent:
        // Consumers subscribe via the server.
        return msg;
    }
  }

  close(reason = 'completed'): void {
    if (this.closed) return;
    try {
      this.emit({
        kind: EVENT_KIND.SessionClose,
        sessionId: this.sessionId,
        reason: reason as 'completed' | 'cancelled' | 'error' | 'timeout',
      });
    } catch {
      /* sink might already be gone */
    }
    this.closed = true;
    try {
      this.sink.close(1000, reason);
    } catch {
      /* ignore */
    }
  }
}
