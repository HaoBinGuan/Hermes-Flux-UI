/**
 * Serialize a live CardTree into a portable PageSchema (UI DSL) that can be
 * replayed through the gateway or handed to Hermes as example output.
 *
 * We keep the mapping symmetric: parsing the serialized JSON with
 * @hermes-flux/protocol's PageSchemaSchema must round-trip back to an
 * equivalent CardTree via dispatch(ui.start) calls.
 */
import {
  EVENT_KIND,
  parseComponentRef,
  parsePageSchema,
  PageSchemaSchema,
  type PageLayoutMode,
  type PageSchema,
  type StreamEvent,
  type UINode,
} from '@hermes-flux/protocol';
import type { CardNode } from './types.js';
import type { CardTree } from './tree.js';
import type { EventDispatcher } from './dispatcher.js';

export interface SerializeOptions {
  layout?: PageLayoutMode;
  /** Explicit ordering of card ids. Defaults to tree.list() order. */
  order?: string[];
  /** Optional per-card layout hints (order/x/y/w/h). */
  layouts?: Record<string, UINode['layout']>;
  /** Optional per-card actions attached to the exported node. */
  actionsFor?: (card: CardNode) => UINode['actions'];
}

/**
 * Turn a CardTree snapshot into a PageSchema (validated).
 *
 * The exported JSON is the exact shape Hermes' flux_ui.render tool would
 * emit; feeding it back through the gateway's `/replay` endpoint or a manual
 * dispatch pipeline produces the same UI.
 */
export function serializeTree(tree: CardTree, options: SerializeOptions = {}): PageSchema {
  const order = options.order ?? tree.list().map((c) => c.id);
  const orderIndex = new Map(order.map((id, i) => [id, i]));

  const nodes: UINode[] = [...tree.list()]
    .sort((a, b) => (orderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER))
    .map((card) => cardToNode(card, options));

  const raw: PageSchema = {
    version: 1,
    layout: options.layout ?? 'inline',
    nodes,
  };

  // Round-trip through the shared schema so downstream consumers receive the
  // same shape produced by the gateway.
  return PageSchemaSchema.parse(raw);
}

function cardToNode(card: CardNode, options: SerializeOptions): UINode {
  const { name, range } = splitComponentRef(card.component);
  const layoutHint = options.layouts?.[card.id];
  const actions = options.actionsFor?.(card) ?? [];
  return {
    id: card.id,
    type: 'component',
    component: name,
    versionRange: range,
    props: { ...card.props },
    ...(layoutHint ? { layout: layoutHint } : {}),
    actions,
  };
}

function splitComponentRef(component: string): { name: string; range: string } {
  const parsed = parseComponentRef(component);
  if (parsed) return parsed;
  return { name: component, range: '^1.0.0' };
}

/**
 * Import a PageSchema back into an existing CardTree via the given dispatcher.
 *
 * Clears the tree first, then emits `ui.start` (+ `ui.done`) for each node in
 * order. Optional `seqStart` lets callers offset seq numbers when replaying
 * into a live stream that already has non-zero seqs.
 */
export interface ReplayOptions {
  seqStart?: number;
  /** Auto-close each card with ui.done after ui.start. Defaults to true. */
  emitDone?: boolean;
}

export function replayPage(
  dispatcher: EventDispatcher,
  schema: unknown,
  opts: ReplayOptions = {},
): PageSchema {
  const page = parsePageSchema(schema);
  const emitDone = opts.emitDone ?? true;
  let seq = opts.seqStart ?? 0;
  const ts = new Date().toISOString();

  dispatcher.tree.clear();
  for (const node of page.nodes) {
    const start: StreamEvent = {
      kind: EVENT_KIND.UiStart,
      seq: seq++,
      ts,
      id: node.id,
      component: `${node.component}@${node.versionRange}`,
      props: node.props,
    } as unknown as StreamEvent;
    dispatcher.dispatch(start);
    if (emitDone) {
      const done: StreamEvent = {
        kind: EVENT_KIND.UiDone,
        seq: seq++,
        ts,
        id: node.id,
      } as unknown as StreamEvent;
      dispatcher.dispatch(done);
    }
  }
  return page;
}
