import type { FluxUITransport } from '@hermes-flux/sdk-transport';
import type { CardNode } from './types.js';
import type { CardTree } from './tree.js';
import type { EventDispatcher } from './dispatcher.js';

/**
 * CardRuntimeContext · what a hosted component sees.
 *
 * A remote component receives one CardRuntimeContext per mount. Every
 * `emit()` call turns into a `client.agent-event` frame. Everything the
 * component needs at runtime is on this object — no reaching back into
 * the SDK internals.
 */
export interface CardRuntimeContext {
  /** Card id this context is bound to. */
  readonly cardId: string;
  /** Latest CardNode snapshot. */
  readonly card: CardNode;

  /** Emit an agent event (drilldown, submit, action). */
  emit(name: string, payload?: Record<string, unknown>): void;
  /** Request a tool run via agent event convention. */
  requestTool(tool: string, args?: Record<string, unknown>): void;
  /** Register a listener for updates on this card. */
  onUpdate(fn: (card: CardNode) => void): () => void;
  /** Get current props snapshot (immutable). */
  getProps<T = Record<string, unknown>>(): T;
  /** Component metadata (from ui.start). */
  readonly component: string;
  readonly resolvedVersion: string | undefined;
}

export interface CreateContextArgs {
  cardId: string;
  tree: CardTree;
  dispatcher: EventDispatcher;
  transport?: FluxUITransport;
  /**
   * Optional local sink for `emit()`. Fires in addition to the transport
   * send (or in place of it, when no transport is available). Useful for
   * design-time hosts like studio-biz that want a UI reaction without a
   * live gateway connection.
   */
  onAgentEvent?: (event: {
    name: string;
    payload: Record<string, unknown>;
    cardId: string;
  }) => void;
}

/**
 * Build a per-Card runtime context. Live-tracks the CardTree so
 * `context.card` and `context.getProps()` always reflect the latest state.
 */
export function createCardRuntimeContext(args: CreateContextArgs): CardRuntimeContext {
  const { cardId, tree, transport, onAgentEvent } = args;

  const currentCard = (): CardNode => {
    const c = tree.get(cardId);
    if (!c) throw new Error(`Card "${cardId}" not found`);
    return c;
  };

  const emit = (name: string, payload: Record<string, unknown> = {}): void => {
    if (transport) transport.sendAgentEvent(name, payload, cardId);
    if (onAgentEvent) {
      try {
        onAgentEvent({ name, payload, cardId });
      } catch {
        // Local sink must never break the caller. Design-time hosts get
        // best-effort delivery.
      }
    }
  };

  const requestTool = (tool: string, argsPayload: Record<string, unknown> = {}): void => {
    emit('tool.request', { tool, args: argsPayload });
  };

  const onUpdate = (fn: (card: CardNode) => void): (() => void) => {
    return tree.subscribeCard(cardId, (c, m) => {
      if (m.type !== 'delete') fn(c);
    });
  };

  return {
    cardId,
    get card(): CardNode {
      return currentCard();
    },
    get component(): string {
      return currentCard().component;
    },
    get resolvedVersion(): string | undefined {
      return currentCard().resolvedVersion;
    },
    emit,
    requestTool,
    onUpdate,
    getProps<T = Record<string, unknown>>(): T {
      return currentCard().props as T;
    },
  };
}
