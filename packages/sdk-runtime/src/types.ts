import type { StreamEvent } from '@hermes-flux/protocol';

/** Life-cycle status of a Card. */
export type CardStatus = 'pending' | 'streaming' | 'ready' | 'error' | 'closed';

export interface CardNode {
  id: string;
  component: string;
  resolvedVersion?: string;
  props: Record<string, unknown>;
  slots?: Record<string, unknown>;
  status: CardStatus;
  error?: { code: string; message: string };
  /** patch count applied (for metrics) */
  patchCount: number;
  /** total tool calls attached to this card */
  toolCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CardMutation {
  type: 'create' | 'update' | 'delete';
  id: string;
  before?: CardNode;
  after?: CardNode;
}

/** Subscriber to card-level changes (React binding hooks into this). */
export type CardSubscriber = (card: CardNode, mutation: CardMutation) => void;
export type TreeSubscriber = (cards: readonly CardNode[]) => void;
export type StreamSubscriber = (event: StreamEvent) => void;

export type Unsubscribe = () => void;

export interface DispatcherStats {
  eventsProcessed: number;
  cardsCreated: number;
  cardsDeleted: number;
  patchesApplied: number;
  toolCallsSeen: number;
}
