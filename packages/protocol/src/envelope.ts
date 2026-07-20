/**
 * Envelope · outer wrapper carrying protocol version + Hermes compatibility.
 *
 * Hermes framework wraps every message with:
 *   { v: 1, session: <hermes-session-id>, msg: <inner> }
 *
 * flux-ui-stream.v1 rides on top with:
 *   {
 *     protocol: "flux-ui-stream.v1",
 *     stream: "server-to-client" | "client-to-server",
 *     event: <StreamEvent>
 *   }
 *
 * This module provides symmetric encode/decode + Hermes compat helpers.
 */
import { z } from 'zod';
import { PROTOCOL_VERSION, CLIENT_KIND } from './constants.js';
import { StreamEventSchema, type StreamEvent } from './events.js';
import { EnvelopeMismatchError } from './errors.js';

// ============ Server → Client envelope ============
export const ServerEnvelopeSchema = z.object({
  protocol: z.literal(PROTOCOL_VERSION),
  stream: z.literal('server-to-client'),
  event: StreamEventSchema,
});

export type ServerEnvelope = z.infer<typeof ServerEnvelopeSchema>;

// ============ Client → Server messages ============
export const ClientAckSchema = z.object({
  kind: z.literal(CLIENT_KIND.Ack),
  seq: z.number().int().nonnegative(),
  sessionId: z.string().min(1),
});

export const ClientResumeSchema = z.object({
  kind: z.literal(CLIENT_KIND.Resume),
  sessionId: z.string().min(1),
  /** Last successfully-processed seq; server will replay from seq+1. */
  lastSeq: z.number().int().nonnegative(),
});

export const ClientCancelSchema = z.object({
  kind: z.literal(CLIENT_KIND.Cancel),
  sessionId: z.string().min(1),
});

export const ClientAgentEventSchema = z.object({
  kind: z.literal(CLIENT_KIND.AgentEvent),
  sessionId: z.string().min(1),
  /** Card id that emitted this event. */
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  payload: z.record(z.unknown()).default({}),
});

export const ClientMessageSchema = z.discriminatedUnion('kind', [
  ClientAckSchema,
  ClientResumeSchema,
  ClientCancelSchema,
  ClientAgentEventSchema,
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const ClientEnvelopeSchema = z.object({
  protocol: z.literal(PROTOCOL_VERSION),
  stream: z.literal('client-to-server'),
  message: ClientMessageSchema,
});

export type ClientEnvelope = z.infer<typeof ClientEnvelopeSchema>;

// ============ Encode / decode ============
export function encodeServerEvent(event: StreamEvent): ServerEnvelope {
  return { protocol: PROTOCOL_VERSION, stream: 'server-to-client', event };
}

export function encodeClientMessage(message: ClientMessage): ClientEnvelope {
  return { protocol: PROTOCOL_VERSION, stream: 'client-to-server', message };
}

/**
 * Parse an incoming server frame. Throws on protocol mismatch or schema failure.
 * Accepts Hermes-wrapped { v, session, msg } and unwraps automatically.
 */
export function decodeServerEnvelope(raw: unknown): ServerEnvelope {
  const unwrapped = unwrapHermes(raw);
  const parsed = ServerEnvelopeSchema.safeParse(unwrapped);
  if (!parsed.success) {
    const proto =
      typeof unwrapped === 'object' && unwrapped && 'protocol' in unwrapped
        ? String((unwrapped as { protocol: unknown }).protocol)
        : '<missing>';
    if (proto !== PROTOCOL_VERSION) {
      throw new EnvelopeMismatchError(proto, PROTOCOL_VERSION);
    }
    // protocol matches but inner event bad – rethrow zod issues
    throw new EnvelopeMismatchError(proto, `${PROTOCOL_VERSION} (invalid event)`);
  }
  return parsed.data;
}

export function decodeClientEnvelope(raw: unknown): ClientEnvelope {
  const unwrapped = unwrapHermes(raw);
  const parsed = ClientEnvelopeSchema.safeParse(unwrapped);
  if (!parsed.success) {
    const proto =
      typeof unwrapped === 'object' && unwrapped && 'protocol' in unwrapped
        ? String((unwrapped as { protocol: unknown }).protocol)
        : '<missing>';
    throw new EnvelopeMismatchError(proto, PROTOCOL_VERSION);
  }
  return parsed.data;
}

// ============ Hermes framework wrapping ============
/**
 * Hermes framework envelope (opaque to flux-ui protocol).
 * We only care about the inner `msg` payload.
 */
export const HermesFrameSchema = z.object({
  v: z.union([z.number(), z.string()]),
  session: z.string().optional(),
  msg: z.unknown(),
});

export type HermesFrame = z.infer<typeof HermesFrameSchema>;

export function wrapHermes(inner: unknown, sessionId?: string): HermesFrame {
  return { v: 1, ...(sessionId ? { session: sessionId } : {}), msg: inner };
}

/**
 * If input is a Hermes-wrapped frame, extract inner payload; otherwise pass through.
 * Detection is duck-typed to keep decode() forgiving of both wrapped and raw inputs.
 */
export function unwrapHermes(raw: unknown): unknown {
  if (
    raw !== null &&
    typeof raw === 'object' &&
    'v' in raw &&
    'msg' in raw &&
    !('protocol' in raw)
  ) {
    return (raw as { msg: unknown }).msg;
  }
  return raw;
}

// ============ Serialization helpers (WebSocket text frames) ============
export function serializeServerEnvelope(env: ServerEnvelope): string {
  return JSON.stringify(env);
}

export function serializeClientEnvelope(env: ClientEnvelope): string {
  return JSON.stringify(env);
}

export function parseFrame(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new EnvelopeMismatchError('<invalid-json>', `${PROTOCOL_VERSION} (${msg})`);
  }
}
