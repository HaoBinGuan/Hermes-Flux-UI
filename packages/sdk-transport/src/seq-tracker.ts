/**
 * Sequence tracker · detects gaps / duplicates in the server stream.
 *
 * The server emits events with strictly monotonic `seq` per session.
 * The tracker:
 *   - reports a "gap" when the next event's seq > lastSeq + 1
 *   - reports a "duplicate" when seq <= lastSeq
 *   - reports "accept" otherwise
 *
 * A gap triggers a `client.resume` (handled by transport). Duplicates are
 * silently dropped (they arrive during resume replay).
 */
export type SeqDecision =
  | { action: 'accept'; seq: number }
  | { action: 'duplicate'; seq: number; lastSeq: number }
  | { action: 'gap'; seq: number; expectedSeq: number };

export class SeqTracker {
  private lastSeq = -1;
  private processedCount = 0;

  reset(): void {
    this.lastSeq = -1;
    this.processedCount = 0;
  }

  get last(): number {
    return this.lastSeq;
  }

  get processed(): number {
    return this.processedCount;
  }

  observe(seq: number): SeqDecision {
    if (!Number.isInteger(seq) || seq < 0) {
      // Malformed seq — treat as duplicate to keep tracker safe.
      return { action: 'duplicate', seq, lastSeq: this.lastSeq };
    }
    if (this.lastSeq < 0) {
      // First event of the session; accept whatever seq the server chose.
      this.lastSeq = seq;
      this.processedCount += 1;
      return { action: 'accept', seq };
    }
    if (seq <= this.lastSeq) {
      return { action: 'duplicate', seq, lastSeq: this.lastSeq };
    }
    if (seq === this.lastSeq + 1) {
      this.lastSeq = seq;
      this.processedCount += 1;
      return { action: 'accept', seq };
    }
    return { action: 'gap', seq, expectedSeq: this.lastSeq + 1 };
  }

  /** After a successful resume, force the pointer forward. */
  forceAdvance(seq: number): void {
    if (seq > this.lastSeq) this.lastSeq = seq;
  }
}
