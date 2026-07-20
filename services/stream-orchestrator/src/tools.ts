/**
 * `flux_ui.render` / `flux_ui.emit` tool integration.
 *
 * The gateway hands us the *raw arguments string* the LLM produced; we parse
 * + Zod-validate + drive orchestrator.emitRender. On any failure we surface an
 * `error` event and return `ok:false` so the router can decide whether to
 * short-circuit the turn.
 */
import {
  FluxUiRenderArgsSchema,
  FluxUiEmitArgsSchema,
  type FluxUiRenderArgs,
  type FluxUiEmitArgs,
  JsonPatchSchema,
  type JsonPatchOp,
} from '@hermes-flux/protocol';
import type { RegistryClient } from '@hermes-flux/registry';
import {
  emitAgentEvent,
  emitError,
  emitRender,
  emitTextDelta,
  emitToolResult,
  emitToolStart,
  emitUiDone,
  emitUiPatch,
  type EmitRenderResult,
} from './emit.js';
import type { OrchestratorEmitContext, OrchestratorSession } from './types.js';

export interface HandleFluxUiRenderArgs {
  session: OrchestratorSession;
  argumentsRaw: string | object;
  registry?: RegistryClient;
  context?: OrchestratorEmitContext;
}

export type HandleFluxUiRenderResult =
  | { ok: true; args: FluxUiRenderArgs; result: EmitRenderResult }
  | { ok: false; issue: string };

export async function handleFluxUiRender(
  input: HandleFluxUiRenderArgs,
): Promise<HandleFluxUiRenderResult> {
  const parsed = parseToolArguments(input.argumentsRaw);
  if (!parsed.ok) {
    emitError(input.session, `Malformed flux_ui.render arguments: ${parsed.issue}`, input.context ?? {});
    return { ok: false, issue: parsed.issue };
  }
  const validated = FluxUiRenderArgsSchema.safeParse(parsed.value);
  if (!validated.success) {
    const summary = validated.error.issues
      .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    emitError(input.session, `flux_ui.render schema: ${summary}`, input.context ?? {});
    return { ok: false, issue: summary };
  }
  const args = validated.data;
  const result = await emitRender(input.session, args.nodes, {
    ...(input.registry ? { registry: input.registry } : {}),
    ...(args.layout ? { layout: args.layout } : {}),
    ...(input.context ?? {}),
  });
  return { ok: true, args, result };
}

export interface HandleFluxUiEmitArgs {
  session: OrchestratorSession;
  argumentsRaw: string | object;
  context?: OrchestratorEmitContext;
}

export type HandleFluxUiEmitResult =
  | { ok: true; args: FluxUiEmitArgs }
  | { ok: false; issue: string };

/**
 * `flux_ui.emit` — companion tool for supplementary agent events. The
 * `name` field selects the wire event to emit; unrecognized names fall
 * back to a generic `agent.event` so the LLM can synthesize card-side
 * actions.
 *
 * Supported names:
 *   - `text.delta`   → payload.text is emitted as a TextDelta
 *   - `ui.patch`     → payload.patch (JSON Patch RFC 6902) applied to cardId
 *   - `ui.done`      → marks cardId as fully rendered
 *   - `tool.start`   → payload.tool [+ args, id] streamed as tool.start
 *   - `tool.result`  → payload.tool + ok [+ result, durationMs, id]
 *   - anything else  → emitted as agent.event { id: cardId, name, payload }
 */
export function handleFluxUiEmit(input: HandleFluxUiEmitArgs): HandleFluxUiEmitResult {
  const parsed = parseToolArguments(input.argumentsRaw);
  if (!parsed.ok) {
    emitError(input.session, `Malformed flux_ui.emit arguments: ${parsed.issue}`, input.context ?? {});
    return { ok: false, issue: parsed.issue };
  }
  const validated = FluxUiEmitArgsSchema.safeParse(parsed.value);
  if (!validated.success) {
    const summary = validated.error.issues
      .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    emitError(input.session, `flux_ui.emit schema: ${summary}`, input.context ?? {});
    return { ok: false, issue: summary };
  }
  const args = validated.data;
  const ctx = input.context ?? {};
  const payload = args.payload as Record<string, unknown>;

  switch (args.name) {
    case 'text.delta': {
      const text = typeof payload['text'] === 'string' ? (payload['text'] as string) : '';
      if (text) emitTextDelta(input.session, text, ctx);
      return { ok: true, args };
    }
    case 'ui.patch': {
      if (!args.cardId) {
        emitError(input.session, 'flux_ui.emit ui.patch requires cardId', ctx, 'FLUX_UI_EMIT_BAD_ARGS');
        return { ok: false, issue: 'ui.patch requires cardId' };
      }
      const patchParse = JsonPatchSchema.safeParse(payload['patch']);
      if (!patchParse.success) {
        const summary = patchParse.error.issues
          .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
          .join('; ');
        emitError(input.session, `flux_ui.emit ui.patch: ${summary}`, ctx, 'FLUX_UI_EMIT_BAD_ARGS');
        return { ok: false, issue: summary };
      }
      emitUiPatch(input.session, { id: args.cardId, patch: patchParse.data as JsonPatchOp[] }, ctx);
      return { ok: true, args };
    }
    case 'ui.done': {
      if (!args.cardId) {
        emitError(input.session, 'flux_ui.emit ui.done requires cardId', ctx, 'FLUX_UI_EMIT_BAD_ARGS');
        return { ok: false, issue: 'ui.done requires cardId' };
      }
      emitUiDone(input.session, { id: args.cardId }, ctx);
      return { ok: true, args };
    }
    case 'tool.start': {
      const tool = typeof payload['tool'] === 'string' ? (payload['tool'] as string) : '';
      if (!tool) {
        emitError(input.session, 'flux_ui.emit tool.start requires payload.tool', ctx, 'FLUX_UI_EMIT_BAD_ARGS');
        return { ok: false, issue: 'tool.start requires payload.tool' };
      }
      const id = typeof payload['id'] === 'string' ? (payload['id'] as string) : `tool_${Date.now().toString(36)}`;
      const toolArgs =
        typeof payload['args'] === 'object' && payload['args'] !== null
          ? (payload['args'] as Record<string, unknown>)
          : {};
      emitToolStart(input.session, { id, tool, args: toolArgs }, ctx);
      return { ok: true, args };
    }
    case 'tool.result': {
      const tool = typeof payload['tool'] === 'string' ? (payload['tool'] as string) : '';
      if (!tool) {
        emitError(input.session, 'flux_ui.emit tool.result requires payload.tool', ctx, 'FLUX_UI_EMIT_BAD_ARGS');
        return { ok: false, issue: 'tool.result requires payload.tool' };
      }
      const id = typeof payload['id'] === 'string' ? (payload['id'] as string) : `tool_${Date.now().toString(36)}`;
      const ok = typeof payload['ok'] === 'boolean' ? (payload['ok'] as boolean) : true;
      const result = payload['result'];
      const durationMs = typeof payload['durationMs'] === 'number' ? (payload['durationMs'] as number) : undefined;
      emitToolResult(
        input.session,
        {
          id,
          tool,
          ok,
          ...(result !== undefined ? { result } : {}),
          ...(durationMs !== undefined ? { durationMs } : {}),
        },
        ctx,
      );
      return { ok: true, args };
    }
    case 'agent.event':
    default: {
      emitAgentEvent(
        input.session,
        {
          ...(args.cardId ? { cardId: args.cardId } : {}),
          name: args.name === 'agent.event'
            ? (typeof payload['name'] === 'string' ? (payload['name'] as string) : 'agent.event')
            : args.name,
          payload,
        },
        ctx,
      );
      return { ok: true, args };
    }
  }
}

function parseToolArguments(raw: string | object): { ok: true; value: unknown } | { ok: false; issue: string } {
  if (typeof raw === 'object' && raw !== null) return { ok: true, value: raw };
  if (typeof raw !== 'string') return { ok: false, issue: 'expected string or object' };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch (err) {
    return { ok: false, issue: err instanceof Error ? err.message : String(err) };
  }
}
