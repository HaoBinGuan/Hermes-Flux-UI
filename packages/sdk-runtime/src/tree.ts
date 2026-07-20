import { applyPatchSafe, validatePatch, type JsonPatch } from '@hermes-flux/protocol';
import type { CardNode, CardStatus, CardSubscriber, TreeSubscriber, Unsubscribe } from './types.js';

/**
 * CardTree · in-memory registry of live Cards.
 *
 * All state changes go through here, produce a CardMutation, and notify
 * per-card + global subscribers.
 */
export class CardTree {
  private cards = new Map<string, CardNode>();
  private cardSubs = new Map<string, Set<CardSubscriber>>();
  private treeSubs = new Set<TreeSubscriber>();
  private snapshot: readonly CardNode[] = [];

  list(): readonly CardNode[] {
    return this.snapshot;
  }

  get(id: string): CardNode | undefined {
    return this.cards.get(id);
  }

  has(id: string): boolean {
    return this.cards.has(id);
  }

  size(): number {
    return this.cards.size;
  }

  createCard(input: {
    id: string;
    component: string;
    resolvedVersion?: string;
    props?: Record<string, unknown>;
    slots?: Record<string, unknown>;
  }): CardNode {
    if (this.cards.has(input.id)) {
      throw new Error(`Card "${input.id}" already exists`);
    }
    const now = new Date().toISOString();
    const card: CardNode = {
      id: input.id,
      component: input.component,
      ...(input.resolvedVersion ? { resolvedVersion: input.resolvedVersion } : {}),
      props: input.props ?? {},
      ...(input.slots ? { slots: input.slots } : {}),
      status: 'streaming',
      patchCount: 0,
      toolCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.cards.set(input.id, card);
    this.notify(card, { type: 'create', id: input.id, after: card });
    return card;
  }

  applyPropPatch(id: string, patch: unknown): CardNode {
    const before = this.mustGet(id);
    const validated: JsonPatch = validatePatch(patch);
    const nextProps = applyPatchSafe(before.props, validated);
    const next: CardNode = {
      ...before,
      props: nextProps as Record<string, unknown>,
      patchCount: before.patchCount + 1,
      updatedAt: new Date().toISOString(),
    };
    this.cards.set(id, next);
    this.notify(next, { type: 'update', id, before, after: next });
    return next;
  }

  setStatus(id: string, status: CardStatus, error?: { code: string; message: string }): CardNode {
    const before = this.mustGet(id);
    const next: CardNode = {
      ...before,
      status,
      ...(error ? { error } : {}),
      updatedAt: new Date().toISOString(),
    };
    // Remove error when transitioning to non-error state.
    if (!error && before.error) delete (next as { error?: unknown }).error;
    this.cards.set(id, next);
    this.notify(next, { type: 'update', id, before, after: next });
    return next;
  }

  incrementToolCount(id: string): CardNode {
    const before = this.mustGet(id);
    const next: CardNode = {
      ...before,
      toolCount: before.toolCount + 1,
      updatedAt: new Date().toISOString(),
    };
    this.cards.set(id, next);
    this.notify(next, { type: 'update', id, before, after: next });
    return next;
  }

  deleteCard(id: string): void {
    const before = this.cards.get(id);
    if (!before) return;
    this.cards.delete(id);
    this.notify(before, { type: 'delete', id, before });
  }

  clear(): void {
    for (const id of Array.from(this.cards.keys())) this.deleteCard(id);
  }

  /**
   * Take a deep-cloned snapshot of the current cards. The returned array is
   * decoupled from the live tree; callers (undo/redo, studio history) can
   * hold references without worrying about mutation.
   *
   * Note: named `snapshotCards()` because the internal snapshot field is
   * already used for the identity-stable read view.
   */
  snapshotCards(): CardNode[] {
    return Array.from(this.cards.values()).map((card) => cloneCard(card));
  }

  /**
   * Replace the whole tree with a set of snapshotted cards. Emits a single
   * batch mutation notice per card so subscribers can rerender.
   */
  restore(snapshot: CardNode[]): void {
    const before = Array.from(this.cards.keys());
    for (const id of before) this.deleteCard(id);
    for (const card of snapshot) {
      const cloned = cloneCard(card);
      this.cards.set(cloned.id, cloned);
      this.notify(cloned, { type: 'create', id: cloned.id, after: cloned });
    }
  }

  subscribeCard(id: string, sub: CardSubscriber): Unsubscribe {
    let set = this.cardSubs.get(id);
    if (!set) {
      set = new Set();
      this.cardSubs.set(id, set);
    }
    set.add(sub);
    return () => {
      set!.delete(sub);
      if (set!.size === 0) this.cardSubs.delete(id);
    };
  }

  subscribe(sub: TreeSubscriber): Unsubscribe {
    this.treeSubs.add(sub);
    return () => this.treeSubs.delete(sub);
  }

  private mustGet(id: string): CardNode {
    const c = this.cards.get(id);
    if (!c) throw new Error(`Card "${id}" not found`);
    return c;
  }

  private notify(card: CardNode, mutation: import('./types.js').CardMutation): void {
    // Refresh snapshot ONCE per mutation for stable identity across reads.
    this.snapshot = Array.from(this.cards.values());
    const perCard = this.cardSubs.get(card.id);
    if (perCard) {
      for (const s of perCard) {
        try {
          s(card, mutation);
        } catch {
          /* subscriber errors must not break dispatch */
        }
      }
    }
    for (const s of this.treeSubs) {
      try {
        s(this.snapshot);
      } catch {
        /* ignore */
      }
    }
  }
}

function cloneCard(card: CardNode): CardNode {
  return {
    ...card,
    props: cloneJsonRecord(card.props),
    ...(card.slots ? { slots: cloneJsonRecord(card.slots) } : {}),
    ...(card.error ? { error: { ...card.error } } : {}),
  };
}

function cloneJsonRecord(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}
