/**
 * UI DSL · what a Hermes agent (through the flux_ui.render tool) may output.
 *
 * Aligns with plan/策划/方案.md §5. Every UI node is validated server-side
 * before it enters the render pipeline; the Agent never emits raw React/JSX
 * and never provides remoteEntry URLs.
 */
import { z } from 'zod';

/** Layout hints understood by the Studio canvas and the chat renderer. */
export const UILayoutSchema = z.object({
  x: z.number().int().min(0).optional(),
  y: z.number().int().min(0).optional(),
  w: z.number().int().min(1).optional(),
  h: z.number().int().min(1).optional(),
  order: z.number().int().min(0).optional(),
  section: z.string().min(1).optional(),
  resizable: z.boolean().optional(),
});

export type UILayout = z.infer<typeof UILayoutSchema>;

/** Cards may declare declarative actions that turn into agent.event round-trips. */
export const UIActionSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['agent.event', 'tool.request', 'link']),
  label: z.string().min(1),
  payload: z.record(z.unknown()).optional(),
});

export type UIAction = z.infer<typeof UIActionSchema>;

/**
 * Base component node. First-party UI DSL only supports type = "component"
 * so far; layout / tabs / form containers are declared here as a union stub
 * so future additions do not break the wire format.
 */
export const UINodeSchema = z.object({
  id: z.string().min(1).max(128),
  type: z.literal('component').default('component'),
  component: z.string().min(1),
  /** Semver range (e.g. "^1.0.0"). Server resolves to a concrete version. */
  versionRange: z.string().min(1).default('^1.0.0'),
  props: z.record(z.unknown()).default({}),
  layout: UILayoutSchema.optional(),
  actions: z.array(UIActionSchema).default([]),
});

export type UINode = z.infer<typeof UINodeSchema>;

/** Layout mode for a group of nodes rendered together. */
export const PageLayoutModeSchema = z.enum(['inline', 'grid', 'dashboard']);

export type PageLayoutMode = z.infer<typeof PageLayoutModeSchema>;

/** A serialized page / Chat turn payload: what Studio exports & what Chat consumes. */
export const PageSchemaSchema = z.object({
  version: z.literal(1).default(1),
  layout: PageLayoutModeSchema.default('inline'),
  nodes: z.array(UINodeSchema),
});

export type PageSchema = z.infer<typeof PageSchemaSchema>;

/**
 * OpenAI function tool: `flux_ui.render`.
 *
 * Hermes may call this tool during a chat completion to render one or more
 * registered flux-ui cards. The Orchestrator intercepts the tool call, runs
 * validateNode() + registry resolve, and streams ui.start/patch/done directly
 * to the client. The LLM does not receive a tool result payload; the tool
 * "side effects" are the streamed UI events.
 */
export const FluxUiRenderArgsSchema = z.object({
  nodes: z.array(UINodeSchema).min(1),
  layout: PageLayoutModeSchema.optional(),
});

export type FluxUiRenderArgs = z.infer<typeof FluxUiRenderArgsSchema>;

/**
 * Companion tool: `flux_ui.emit`. Allows the LLM to attach text.delta or ask
 * the client to trigger a card action. Only the schema is exported this
 * phase; the runtime wiring is optional.
 */
export const FluxUiEmitArgsSchema = z.object({
  cardId: z.string().min(1).max(128).optional(),
  name: z.string().min(1),
  payload: z.record(z.unknown()).default({}),
});

export type FluxUiEmitArgs = z.infer<typeof FluxUiEmitArgsSchema>;

/** Build JSON schemas for OpenAI function calling. */
export interface FluxUiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * Hand-maintained JSON Schema for OpenAI function calling.
 *
 * This mirrors {@link FluxUiRenderArgsSchema} + {@link FluxUiEmitArgsSchema}.
 * If you change the Zod schemas above, also update these constants and the
 * `ui-dsl.tools.snapshot.test` in packages/protocol/tests keeps them in sync.
 */
const UI_LAYOUT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    x: { type: 'integer', minimum: 0 },
    y: { type: 'integer', minimum: 0 },
    w: { type: 'integer', minimum: 1 },
    h: { type: 'integer', minimum: 1 },
    order: { type: 'integer', minimum: 0 },
    resizable: { type: 'boolean' },
    section: { type: 'string', minLength: 1 },
  },
};

const UI_ACTION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'type', 'label'],
  properties: {
    id: { type: 'string', minLength: 1 },
    type: { type: 'string', enum: ['agent.event', 'tool.request', 'link'] },
    label: { type: 'string', minLength: 1 },
    payload: { type: 'object', additionalProperties: true },
  },
};

const UI_NODE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'component'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 128 },
    type: { type: 'string', enum: ['component'], default: 'component' },
    component: {
      type: 'string',
      minLength: 1,
      description:
        'Registered component name (namespace.name). No remoteEntry URLs; the server resolves the actual bundle.',
    },
    versionRange: {
      type: 'string',
      minLength: 1,
      default: '^1.0.0',
      description: 'Semver range; server picks the highest matching version.',
    },
    props: { type: 'object', additionalProperties: true },
    layout: UI_LAYOUT_JSON_SCHEMA,
    actions: { type: 'array', items: UI_ACTION_JSON_SCHEMA, default: [] },
  },
};

const FLUX_UI_RENDER_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['nodes'],
  properties: {
    nodes: { type: 'array', minItems: 1, items: UI_NODE_JSON_SCHEMA },
    layout: { type: 'string', enum: ['inline', 'grid', 'dashboard'] },
  },
};

const FLUX_UI_EMIT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['name'],
  properties: {
    cardId: { type: 'string', minLength: 1, maxLength: 128 },
    name: { type: 'string', minLength: 1 },
    payload: { type: 'object', additionalProperties: true, default: {} },
  },
};

export const FLUX_UI_TOOL_RENDER: FluxUiToolDefinition = {
  type: 'function',
  function: {
    name: 'flux_ui.render',
    description:
      'Render one or more registered Flux UI cards. Server validates every node against the component registry; you cannot emit remoteEntry URLs or unknown components. The tool has no textual return value — its side effect is to stream ui.start / ui.patch / ui.done to the browser.',
    parameters: FLUX_UI_RENDER_JSON_SCHEMA as Record<string, unknown>,
  },
};

export const FLUX_UI_TOOL_EMIT: FluxUiToolDefinition = {
  type: 'function',
  function: {
    name: 'flux_ui.emit',
    description:
      [
        'Emit a supplementary Flux UI stream event. Prefer flux_ui.render for structured UI output.',
        'Supported name values:',
        '- "text.delta": payload.text is streamed as an assistant delta.',
        '- "ui.patch": cardId + payload.patch (JSON Patch RFC 6902 ops) mutate a previously rendered card.',
        '- "ui.done": cardId marks a previously started card as fully rendered.',
        '- "tool.start": payload.tool (+ optional args, id) opens a tool span.',
        '- "tool.result": payload.tool + ok (+ optional result, durationMs, id) closes it.',
        '- any other name: emitted as a generic agent.event { id: cardId, name, payload } so downstream observers can react.',
      ].join(' '),
    parameters: FLUX_UI_EMIT_JSON_SCHEMA as Record<string, unknown>,
  },
};

/** All flux_ui tools bundled together. Pass this array to OpenAI SDK `tools`. */
export const FLUX_UI_TOOLS: readonly FluxUiToolDefinition[] = [FLUX_UI_TOOL_RENDER, FLUX_UI_TOOL_EMIT];

/** Exported JSON Schemas (useful for docs, MCP registration, tests). */
export const JSON_SCHEMAS = {
  UILayout: UI_LAYOUT_JSON_SCHEMA,
  UIAction: UI_ACTION_JSON_SCHEMA,
  UINode: UI_NODE_JSON_SCHEMA,
  FluxUiRenderArgs: FLUX_UI_RENDER_JSON_SCHEMA,
  FluxUiEmitArgs: FLUX_UI_EMIT_JSON_SCHEMA,
} as const;

/**
 * Validate a raw UINode payload. Throws with a schema-issue array on failure.
 * Callers should catch and translate into an `error` StreamEvent.
 */
export function parseUINode(input: unknown): UINode {
  return UINodeSchema.parse(input);
}

export function safeParseUINode(input: unknown):
  | { ok: true; node: UINode }
  | { ok: false; issues: z.ZodIssue[] } {
  const r = UINodeSchema.safeParse(input);
  if (r.success) return { ok: true, node: r.data };
  return { ok: false, issues: r.error.issues };
}

export function parsePageSchema(input: unknown): PageSchema {
  return PageSchemaSchema.parse(input);
}

export function safeParsePageSchema(input: unknown):
  | { ok: true; page: PageSchema }
  | { ok: false; issues: z.ZodIssue[] } {
  const r = PageSchemaSchema.safeParse(input);
  if (r.success) return { ok: true, page: r.data };
  return { ok: false, issues: r.error.issues };
}
