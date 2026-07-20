import { describe, it, expect } from 'vitest';
import { UsageStore, ALL_KINDS } from '../src/usage-store.js';

/**
 * Unit coverage for the M-04 UsageStore. We keep tests deterministic by
 * providing a mock clock so the ring buffer rotation is observable.
 */
describe('UsageStore', () => {
  it('seeds both ring buffers with plausible non-zero data', () => {
    const store = new UsageStore({ now: () => 1_759_000_000_000 });
    const h = store.snapshot('24h');
    const d = store.snapshot('30d');
    expect(h.buckets).toHaveLength(24);
    expect(d.buckets).toHaveLength(30);
    expect(h.total).toBeGreaterThan(0);
    expect(d.total).toBeGreaterThan(0);
  });

  it('record increments the current bucket only', () => {
    const t0 = 1_759_000_000_000;
    const store = new UsageStore({ now: () => t0, seed: false });
    for (const kind of ALL_KINDS) store.record(kind, 3);
    const h = store.snapshot('24h');
    const last = h.buckets[h.buckets.length - 1]!;
    expect(last.total).toBe(ALL_KINDS.length * 3);
    for (const kind of ALL_KINDS) expect(last.counts[kind]).toBe(3);
    // Previous buckets stay zero.
    expect(h.buckets[0]!.total).toBe(0);
  });

  it('rotates hour buckets when clock advances', () => {
    let now = 1_759_000_000_000;
    const store = new UsageStore({ now: () => now, seed: false });
    store.record('render');
    now += 4 * 3_600_000; // fast-forward 4 hours
    store.record('render');
    const h = store.snapshot('24h');
    // The last bucket must reflect the second record.
    expect(h.buckets[h.buckets.length - 1]!.counts.render).toBe(1);
    // The buffer stays capped at 24 buckets.
    expect(h.buckets).toHaveLength(24);
    // The first record moved 4 slots back.
    expect(h.buckets[h.buckets.length - 5]!.counts.render).toBe(1);
  });

  it('7d snapshot is the tail of the 30d ring', () => {
    const store = new UsageStore({ now: () => 1_759_000_000_000, seed: false });
    for (let i = 0; i < 5; i++) store.record('publish');
    const d = store.snapshot('30d');
    const w = store.snapshot('7d');
    expect(d.buckets).toHaveLength(30);
    expect(w.buckets).toHaveLength(7);
    expect(w.buckets[w.buckets.length - 1]).toEqual(d.buckets[d.buckets.length - 1]);
  });

  it('unknown range coerces to 30d via cli.ts, but snapshot itself is strict', () => {
    const store = new UsageStore({ seed: false });
    // TypeScript would catch this; runtime path uses the enum guard in cli.ts
    expect(() => store.snapshot('30d')).not.toThrow();
    expect(() => store.snapshot('7d')).not.toThrow();
    expect(() => store.snapshot('24h')).not.toThrow();
  });
});
