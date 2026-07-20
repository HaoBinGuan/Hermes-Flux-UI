/**
 * StreamEvent · flux-ui-stream.v1 event kinds
 *
 * Every event carries:
 *   - kind: discriminator
 *   - seq: monotonic sequence (per session, gap → resume)
 *   - id: card id (only for ui.*, tool.*)
 *   - ts: server-emitted ISO timestamp
 *
 * The renderer processes events strictly in seq order. seq gaps trigger
 * a `client.resume` request (see envelope.ts).
 */
import { z } from 'zod';
import { EVENT_KIND } from './constants.js';
import { JsonPatchSchema } from './patch.js';
import { EventValidationError } from './errors.js';

// ------------- shared helpers -------------
const CardId = z.string().min(1).max(128);
const Seq = z.number().int().nonnegative();
const Ts = z.string().datetime();
const SessionId = z.string().min(1).max(128);

/**
 * Hermes compatibility passthrough fields.
 * Every StreamEvent may carry these optional identifiers; they are opaque to
 * the flux-ui-stream.v1 renderer but must survive envelope round-trips so
 * Inspector, tracing, and Agent Gateway can correlate turns / tools / spans.
 *
 * See plan/策划/方案.md §5.1 for the compatibility contract.
 */
const HermesCompatFields = {
  turnId: z.string().min(1).max(128).optional(),
  traceId: z.string().min(1).max(128).optional(),
  toolCallId: z.string().min(1).max(128).optional(),
} as const;

// ------------- session.open / close -------------
export const SessionOpenSchema = z.object({
  kind: z.literal(EVENT_KIND.SessionOpen),
  seq: Seq,
  ts: Ts,
  sessionId: SessionId,
  agentId: z.string().min(1),
  tenant: z.string().min(1).optional(),
  metadata: z.record(z.unknown()).optional(),
  ...HermesCompatFields,
});

export const SessionCloseSchema = z.object({
  kind: z.literal(EVENT_KIND.SessionClose),
  seq: Seq,
  ts: Ts,
  sessionId: SessionId,
  reason: z.enum(['completed', 'cancelled', 'error', 'timeout']),
  ...HermesCompatFields,
});

// ------------- text.delta -------------
export const TextDeltaSchema = z.object({
  kind: z.literal(EVENT_KIND.TextDelta),
  seq: Seq,
  ts: Ts,
  id: CardId.optional(), // omitted → append to session stream
  text: z.string(),
  ...HermesCompatFields,
});

// ------------- ui.start -------------
export const UiStartSchema = z.object({
  kind: z.literal(EVENT_KIND.UiStart),
  seq: Seq,
  ts: Ts,
  id: CardId,
  /** Component ref like "sales.metric-card@^1.0.0" - resolved by registry. */
  component: z.string().min(1),
  /** Optional resolved concrete version (server-provided hint). */
  resolvedVersion: z.string().optional(),
  /** Initial props snapshot. */
  props: z.record(z.unknown()).default({}),
  /** Optional slots (named children) for composite cards. */
  slots: z.record(z.unknown()).optional(),
  ...HermesCompatFields,
});

// ------------- ui.patch -------------
export const UiPatchSchema = z.object({
  kind: z.literal(EVENT_KIND.UiPatch),
  seq: Seq,
  ts: Ts,
  id: CardId,
  /** JSON Patch (RFC 6902) applied against the current card node. */
  patch: JsonPatchSchema,
  ...HermesCompatFields,
});

// ------------- ui.done -------------
export const UiDoneSchema = z.object({
  kind: z.literal(EVENT_KIND.UiDone),
  seq: Seq,
  ts: Ts,
  id: CardId,
  /** Render summary metrics (server-side timings, optional). */
  metrics: z
    .object({
      renderedInMs: z.number().nonnegative().optional(),
      patchCount: z.number().int().nonnegative().optional(),
    })
    .optional(),
  ...HermesCompatFields,
});

// ------------- tool.* -------------
export const ToolStartSchema = z.object({
  kind: z.literal(EVENT_KIND.ToolStart),
  seq: Seq,
  ts: Ts,
  id: CardId,
  tool: z.string().min(1),
  args: z.record(z.unknown()).default({}),
  turn: z.number().int().nonnegative().optional(),
  ...HermesCompatFields,
});

export const ToolResultSchema = z.object({
  kind: z.literal(EVENT_KIND.ToolResult),
  seq: Seq,
  ts: Ts,
  id: CardId,
  tool: z.string().min(1),
  ok: z.boolean(),
  durationMs: z.number().nonnegative().optional(),
  /** Result summary; heavy payloads should be referenced by URI. */
  result: z.unknown().optional(),
  ...HermesCompatFields,
});

export const ToolErrorSchema = z.object({
  kind: z.literal(EVENT_KIND.ToolError),
  seq: Seq,
  ts: Ts,
  id: CardId,
  tool: z.string().min(1),
  code: z.string(),
  message: z.string(),
  ...HermesCompatFields,
});

// ------------- agent.event -------------
export const AgentEventSchema = z.object({
  kind: z.literal(EVENT_KIND.AgentEvent),
  seq: Seq,
  ts: Ts,
  id: CardId.optional(),
  name: z.string().min(1),
  payload: z.record(z.unknown()).default({}),
  ...HermesCompatFields,
});

// ------------- error -------------
export const ErrorSchema = z.object({
  kind: z.literal(EVENT_KIND.Error),
  seq: Seq,
  ts: Ts,
  id: CardId.optional(),
  code: z.string(),
  message: z.string(),
  fatal: z.boolean().default(false),
  ...HermesCompatFields,
});

// ------------- heartbeat -------------
export const HeartbeatSchema = z.object({
  kind: z.literal(EVENT_KIND.Heartbeat),
  seq: Seq,
  ts: Ts,
  ...HermesCompatFields,
});

// ------------- Union -------------
export const StreamEventSchema = z.discriminatedUnion('kind', [
  SessionOpenSchema,
  SessionCloseSchema,
  TextDeltaSchema,
  UiStartSchema,
  UiPatchSchema,
  UiDoneSchema,
  ToolStartSchema,
  ToolResultSchema,
  ToolErrorSchema,
  AgentEventSchema,
  ErrorSchema,
  HeartbeatSchema,
]);

// ------------- Types -------------
export type SessionOpenEvent = z.infer<typeof SessionOpenSchema>;
export type SessionCloseEvent = z.infer<typeof SessionCloseSchema>;
export type TextDeltaEvent = z.infer<typeof TextDeltaSchema>;
export type UiStartEvent = z.infer<typeof UiStartSchema>;
export type UiPatchEvent = z.infer<typeof UiPatchSchema>;
export type UiDoneEvent = z.infer<typeof UiDoneSchema>;
export type ToolStartEvent = z.infer<typeof ToolStartSchema>;
export type ToolResultEvent = z.infer<typeof ToolResultSchema>;
export type ToolErrorEvent = z.infer<typeof ToolErrorSchema>;
export type AgentEvent = z.infer<typeof AgentEventSchema>;
export type ErrorEvent = z.infer<typeof ErrorSchema>;
export type HeartbeatEvent = z.infer<typeof HeartbeatSchema>;

export type StreamEvent =
  | SessionOpenEvent
  | SessionCloseEvent
  | TextDeltaEvent
  | UiStartEvent
  | UiPatchEvent
  | UiDoneEvent
  | ToolStartEvent
  | ToolResultEvent
  | ToolErrorEvent
  | AgentEvent
  | ErrorEvent
  | HeartbeatEvent;

// ------------- Validator -------------
export function validateStreamEvent(input: unknown): StreamEvent {
  const r = StreamEventSchema.safeParse(input);
  if (!r.success) {
    const kind =
      (typeof input === 'object' && input && 'kind' in input && String((input as { kind: unknown }).kind)) || 'unknown';
    throw new EventValidationError(kind, r.error.issues);
  }
  return r.data;
}

/** Non-throwing variant for hot paths. */
export function safeValidateStreamEvent(input: unknown):
  | { ok: true; event: StreamEvent }
  | { ok: false; error: EventValidationError } {
  const r = StreamEventSchema.safeParse(input);
  if (!r.success) {
    const kind =
      (typeof input === 'object' && input && 'kind' in input && String((input as { kind: unknown }).kind)) || 'unknown';
    return { ok: false, error: new EventValidationError(kind, r.error.issues) };
  }
  return { ok: true, event: r.data };
}
