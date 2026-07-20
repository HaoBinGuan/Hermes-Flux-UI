import { EVENT_KIND, type StreamEvent } from '@hermes-flux/protocol';
import { CardTree } from './tree.js';
import type { DispatcherStats, StreamSubscriber, Unsubscribe } from './types.js';

/**
 * EventDispatcher · turns StreamEvent into CardTree mutations.
 *
 * Also fans out raw events to StreamSubscribers (for logging, dev tools, chat UI).
 */
export class EventDispatcher {
  readonly tree: CardTree;
  private readonly stats: DispatcherStats = {
    eventsProcessed: 0,
    cardsCreated: 0,
    cardsDeleted: 0,
    patchesApplied: 0,
    toolCallsSeen: 0,
  };
  private subs = new Set<StreamSubscriber>();
  /** Track text-delta buffers per card for future rendering. */
  private textBuffers = new Map<string, string>();

  constructor(tree: CardTree = new CardTree()) {
    this.tree = tree;
  }

  getStats(): DispatcherStats {
    return { ...this.stats };
  }

  getTextBuffer(cardId?: string): string {
    return this.textBuffers.get(cardId ?? '__session__') ?? '';
  }

  subscribeStream(sub: StreamSubscriber): Unsubscribe {
    this.subs.add(sub);
    return () => this.subs.delete(sub);
  }

  dispatch(event: StreamEvent): void {
    this.stats.eventsProcessed += 1;
    try {
      this.route(event);
    } catch (e: unknown) {
      // Runtime errors must not kill the transport; surface as card error if possible.
      if ('id' in event && event.id) {
        const c = this.tree.get(event.id);
        if (c) {
          this.tree.setStatus(event.id, 'error', {
            code: 'DISPATCH_ERROR',
            message: e instanceof Error ? e.message : String(e),
          });
        }
      }
    }
    for (const s of this.subs) {
      try {
        s(event);
      } catch {
        /* ignore */
      }
    }
  }

  private route(event: StreamEvent): void {
    switch (event.kind) {
      case EVENT_KIND.SessionOpen:
      case EVENT_KIND.SessionClose:
      case EVENT_KIND.Heartbeat:
        return;

      case EVENT_KIND.TextDelta: {
        const key = event.id ?? '__session__';
        const cur = this.textBuffers.get(key) ?? '';
        this.textBuffers.set(key, cur + event.text);
        return;
      }

      case EVENT_KIND.UiStart: {
        const created = this.tree.createCard({
          id: event.id,
          component: event.component,
          ...(event.resolvedVersion ? { resolvedVersion: event.resolvedVersion } : {}),
          props: event.props ?? {},
          ...(event.slots ? { slots: event.slots as Record<string, unknown> } : {}),
        });
        this.stats.cardsCreated += 1;
        void created;
        return;
      }

      case EVENT_KIND.UiPatch: {
        this.tree.applyPropPatch(event.id, event.patch);
        this.stats.patchesApplied += 1;
        return;
      }

      case EVENT_KIND.UiDone: {
        if (this.tree.has(event.id)) this.tree.setStatus(event.id, 'ready');
        return;
      }

      case EVENT_KIND.ToolStart:
      case EVENT_KIND.ToolResult:
      case EVENT_KIND.ToolError: {
        if (this.tree.has(event.id)) this.tree.incrementToolCount(event.id);
        this.stats.toolCallsSeen += 1;
        return;
      }

      case EVENT_KIND.AgentEvent:
      case EVENT_KIND.Error:
        // No implicit tree change; consumers via subscribeStream handle these.
        return;
    }
  }
}
