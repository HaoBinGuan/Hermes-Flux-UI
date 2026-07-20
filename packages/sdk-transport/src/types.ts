import type { StreamEvent, ClientMessage } from '@hermes-flux/protocol';

/** Minimal WebSocket surface we depend on (browser WS + node ws are compatible). */
export interface WSLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((this: WSLike, ev: unknown) => unknown) | null;
  onmessage: ((this: WSLike, ev: { data: unknown }) => unknown) | null;
  onerror: ((this: WSLike, ev: unknown) => unknown) | null;
  onclose: ((this: WSLike, ev: { code?: number; reason?: string }) => unknown) | null;
}

/** Factory returns a *new* connection instance every time. */
export type WSFactory = (url: string, protocols?: string | string[]) => WSLike;

export const WS_STATE = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 } as const;

export interface TransportOptions {
  url: string;
  wsFactory: WSFactory;
  /** Persistent session id (used for resume). Auto-generated if omitted. */
  sessionId?: string;
  /** Backoff config; defaults to {min:500, max:15000, factor:2, jitter:0.2}. */
  backoff?: BackoffOptions;
  /** How often to ack processed events (every N events). Default 8. */
  ackEvery?: number;
  /** Force ack after this many ms of inactivity. Default 2000. */
  ackFlushMs?: number;
  /** Heartbeat idle timeout — if no heartbeat/event for this long, force reconnect. Default 45000. */
  idleTimeoutMs?: number;
  /** Max reconnect attempts before giving up. Default Infinity. */
  maxRetries?: number;
  /** Called on every event after schema validation + seq gap handling. */
  onEvent: (e: StreamEvent) => void;
  /** Optional lifecycle hooks. */
  onOpen?: () => void;
  onClose?: (reason: string) => void;
  onError?: (err: Error) => void;
  onStateChange?: (state: TransportState) => void;
}

export interface BackoffOptions {
  min: number;
  max: number;
  factor: number;
  jitter: number; // 0..1
}

export type TransportState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed';

/** Extra data emitted to onEvent — merged onto StreamEvent isn't safe, so kept separate. */
export interface TransportEventMeta {
  droppedDuplicate?: boolean;
  gapDetected?: boolean;
}

// Re-export ClientMessage for convenience
export type { ClientMessage, StreamEvent };
