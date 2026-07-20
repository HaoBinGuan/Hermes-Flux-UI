import {
  EVENT_KIND,
  type StreamEvent,
  type UINode,
  type PageLayoutMode,
  type JsonPatchOp,
} from '@hermes-flux/protocol';
import type { RegistryClient } from '@hermes-flux/registry';
import { validateNode, type ValidationIssue } from './validate.js';
import type { OrchestratorEmitContext, OrchestratorSession } from './types.js';

export interface EmitRenderOptions extends OrchestratorEmitContext {
  registry?: RegistryClient;
  layout?: PageLayoutMode;
  /** Whether to emit ui.done immediately after ui.start. Default true. */
  emitDone?: boolean;
  onIssue?: (issue: ValidationIssue, node?: UINode) => void;
}

export interface EmitRenderResult {
  emitted: StreamEvent[];
  errors: ValidationIssue[];
}

/**
 * Consume a batch of DSL nodes and turn each into ui.start (+ optional
 * ui.done). Invalid nodes yield an `error` event and are skipped.
 */
export async function emitRender(
  session: OrchestratorSession,
  nodes: unknown[],
  options: EmitRenderOptions = {},
): Promise<EmitRenderResult> {
  const { registry, emitDone = true } = options;
  const emitted: StreamEvent[] = [];
  const errors: ValidationIssue[] = [];

  for (const raw of nodes) {
    const outcome = await validateNode(raw, registry);
    if (!outcome.ok) {
      errors.push(...outcome.issues);
      emitted.push(emitError(session, outcome.issues, options));
      continue;
    }
    const startExtras: Record<string, unknown> = {
      ...(outcome.resolvedVersion ? { resolvedVersion: outcome.resolvedVersion } : {}),
      ...compat(options),
    };
    const start = session.emit({
      kind: EVENT_KIND.UiStart,
      id: outcome.node.id,
      component: `${outcome.node.component}@${outcome.node.versionRange}`,
      props: outcome.node.props,
      ...startExtras,
    } as unknown as StreamEvent);
    emitted.push(start);

    if (emitDone) {
      const done = session.emit({
        kind: EVENT_KIND.UiDone,
        id: outcome.node.id,
        ...compat(options),
      } as unknown as StreamEvent);
      emitted.push(done);
    }
  }
  return { emitted, errors };
}

/** Emit a single `error` event covering one or more validation issues. */
export function emitError(
  session: OrchestratorSession,
  issues: ValidationIssue[] | string,
  ctx: OrchestratorEmitContext = {},
  code = 'FLUX_UI_RENDER',
): StreamEvent {
  const message =
    typeof issues === 'string'
      ? issues
      : issues
          .map((i) => `${i.code}: ${i.message}${i.path ? ` (${i.path})` : ''}`)
          .join('; ');
  return session.emit({
    kind: EVENT_KIND.Error,
    code,
    message,
    fatal: false,
    ...compat(ctx),
  } as unknown as StreamEvent);
}

export function emitTextDelta(
  session: OrchestratorSession,
  text: string,
  ctx: OrchestratorEmitContext = {},
): StreamEvent {
  return session.emit({
    kind: EVENT_KIND.TextDelta,
    text,
    ...compat(ctx),
  } as unknown as StreamEvent);
}

export function emitToolStart(
  session: OrchestratorSession,
  args: { id: string; tool: string; args?: Record<string, unknown> },
  ctx: OrchestratorEmitContext = {},
): StreamEvent {
  return session.emit({
    kind: EVENT_KIND.ToolStart,
    id: args.id,
    tool: args.tool,
    args: args.args ?? {},
    ...compat(ctx),
  } as unknown as StreamEvent);
}

export function emitToolResult(
  session: OrchestratorSession,
  args: { id: string; tool: string; ok: boolean; result?: unknown; durationMs?: number },
  ctx: OrchestratorEmitContext = {},
): StreamEvent {
  return session.emit({
    kind: EVENT_KIND.ToolResult,
    id: args.id,
    tool: args.tool,
    ok: args.ok,
    ...(args.result !== undefined ? { result: args.result } : {}),
    ...(args.durationMs !== undefined ? { durationMs: args.durationMs } : {}),
    ...compat(ctx),
  } as unknown as StreamEvent);
}

/**
 * Emit `ui.patch` — a JSON Patch (RFC 6902) applied to an existing card node
 * so the LLM can nudge props reactively (e.g. update a metric value as fresh
 * data lands) without re-emitting the whole card.
 */
export function emitUiPatch(
  session: OrchestratorSession,
  args: { id: string; patch: JsonPatchOp[] },
  ctx: OrchestratorEmitContext = {},
): StreamEvent {
  return session.emit({
    kind: EVENT_KIND.UiPatch,
    id: args.id,
    patch: args.patch,
    ...compat(ctx),
  } as unknown as StreamEvent);
}

/**
 * Emit `ui.done` — marks a previously started card node as fully rendered.
 * Useful when the agent streams partial props via `ui.patch` and then closes.
 */
export function emitUiDone(
  session: OrchestratorSession,
  args: { id: string },
  ctx: OrchestratorEmitContext = {},
): StreamEvent {
  return session.emit({
    kind: EVENT_KIND.UiDone,
    id: args.id,
    ...compat(ctx),
  } as unknown as StreamEvent);
}

/**
 * Emit `agent.event` — mirrors what a client card would send via
 * `context.emit()`. Useful when the LLM wants to synthesize a card-side
 * action for downstream observers (e.g. "clicked drilldown on card X").
 */
export function emitAgentEvent(
  session: OrchestratorSession,
  args: { cardId?: string; name: string; payload?: Record<string, unknown> },
  ctx: OrchestratorEmitContext = {},
): StreamEvent {
  return session.emit({
    kind: EVENT_KIND.AgentEvent,
    ...(args.cardId ? { id: args.cardId } : {}),
    name: args.name,
    payload: args.payload ?? {},
    ...compat(ctx),
  } as unknown as StreamEvent);
}

function compat(ctx: OrchestratorEmitContext): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (ctx.turnId) out['turnId'] = ctx.turnId;
  if (ctx.traceId) out['traceId'] = ctx.traceId;
  if (ctx.toolCallId) out['toolCallId'] = ctx.toolCallId;
  return out;
}
