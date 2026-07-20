/**
 * UsageStore · lightweight in-memory time-series counter that feeds the
 * flux-ui-admin DevCenter "组件调用趋势" panel (M-04).
 *
 * We keep three ring buffers whose bucket resolution matches the pill on
 * the admin panel:
 *
 *   - 24h  ->  24 buckets of 1 hour
 *   - 7d   ->   7 buckets of 1 day
 *   - 30d  ->  30 buckets of 1 day
 *
 * Each bucket carries a running count per event kind. The current point in
 * time is the last bucket in the array; older points are earlier indices.
 * We use wall-clock hours/days as the anchor so the buckets are stable
 * across process restarts and only reset when they naturally slide out.
 *
 * `record(kind)` is called from `cli.ts` at every render call, override
 * change, publish transition, conversation upsert, etc. The values are
 * intentionally noisy on purpose - a dev cluster with a single user should
 * still see the panel move when they click around.
 */

export type UsageKind = 'render' | 'publish' | 'override' | 'conversation' | 'agent-event';
export type UsageRange = '24h' | '7d' | '30d';

interface Bucket {
  /** ISO label for the bucket ("2026-07-18T20" or "2026-07-18"). */
  label: string;
  /** Ms epoch representing the start of the bucket. */
  startedAt: number;
  /** Counters per event kind. */
  counts: Record<UsageKind, number>;
  /** Sum of counters (for the primary series). */
  total: number;
}

const ALL_KINDS: readonly UsageKind[] = ['render', 'publish', 'override', 'conversation', 'agent-event'];

function emptyCounts(): Record<UsageKind, number> {
  return { render: 0, publish: 0, override: 0, conversation: 0, 'agent-event': 0 };
}

function hourBucketStart(t: number): number {
  const d = new Date(t);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}
function dayBucketStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n);
}
function hourLabel(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}`;
}
function dayLabel(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export interface UsageStoreOptions {
  /** Injectable clock for tests. Defaults to `Date.now()`. */
  now?: () => number;
  /**
   * Seed the store with synthetic pre-existing traffic so the panel is
   * never blank on a fresh process. Defaults to true; tests pass false.
   */
  seed?: boolean;
}

export class UsageStore {
  private readonly now: () => number;
  private hours: Bucket[];
  private days: Bucket[];

  constructor(opts: UsageStoreOptions = {}) {
    this.now = opts.now ?? (() => Date.now());
    this.hours = this.buildHours();
    this.days = this.buildDays();
    if (opts.seed !== false) this.seed();
  }

  /** Increment counters for a single event. */
  record(kind: UsageKind, weight = 1): void {
    this.rotate();
    const h = this.hours[this.hours.length - 1];
    const d = this.days[this.days.length - 1];
    if (h) {
      h.counts[kind] += weight;
      h.total += weight;
    }
    if (d) {
      d.counts[kind] += weight;
      d.total += weight;
    }
  }

  /** Snapshot the ring buffer for the given range. */
  snapshot(range: UsageRange): {
    range: UsageRange;
    buckets: Array<{ label: string; startedAt: number; total: number; counts: Record<UsageKind, number> }>;
    total: number;
  } {
    this.rotate();
    const source = range === '24h' ? this.hours : range === '7d' ? this.days.slice(-7) : this.days;
    const buckets = source.map((b) => ({
      label: b.label,
      startedAt: b.startedAt,
      total: b.total,
      counts: { ...b.counts },
    }));
    const total = buckets.reduce((sum, b) => sum + b.total, 0);
    return { range, buckets, total };
  }

  /** Diagnostic helper. */
  size(): { hours: number; days: number } {
    return { hours: this.hours.length, days: this.days.length };
  }

  private buildHours(): Bucket[] {
    const now = this.now();
    const list: Bucket[] = [];
    for (let i = 23; i >= 0; i--) {
      const start = hourBucketStart(now - i * 3_600_000);
      list.push({ label: hourLabel(start), startedAt: start, counts: emptyCounts(), total: 0 });
    }
    return list;
  }

  private buildDays(): Bucket[] {
    const now = this.now();
    const list: Bucket[] = [];
    for (let i = 29; i >= 0; i--) {
      const start = dayBucketStart(now - i * 86_400_000);
      list.push({ label: dayLabel(start), startedAt: start, counts: emptyCounts(), total: 0 });
    }
    return list;
  }

  private rotate(): void {
    const now = this.now();
    // Slide hours forward until the last bucket contains `now`.
    const currentHourStart = hourBucketStart(now);
    const lastH = this.hours[this.hours.length - 1];
    if (lastH && currentHourStart > lastH.startedAt) {
      const diff = Math.round((currentHourStart - lastH.startedAt) / 3_600_000);
      for (let i = 0; i < diff; i++) {
        const start = lastH.startedAt + (i + 1) * 3_600_000;
        this.hours.push({ label: hourLabel(start), startedAt: start, counts: emptyCounts(), total: 0 });
      }
      while (this.hours.length > 24) this.hours.shift();
    }
    // Same for days.
    const currentDayStart = dayBucketStart(now);
    const lastD = this.days[this.days.length - 1];
    if (lastD && currentDayStart > lastD.startedAt) {
      const diff = Math.round((currentDayStart - lastD.startedAt) / 86_400_000);
      for (let i = 0; i < diff; i++) {
        const start = lastD.startedAt + (i + 1) * 86_400_000;
        this.days.push({ label: dayLabel(start), startedAt: start, counts: emptyCounts(), total: 0 });
      }
      while (this.days.length > 30) this.days.shift();
    }
  }

  /**
   * Seed the panel with a plausible sinusoidal traffic pattern so it isn't
   * empty on a fresh process, matching what SEED_EVENTS did for
   * Observatory. Numbers are intentionally small so live traffic still
   * moves the curve visibly.
   */
  private seed(): void {
    const seedBucket = (b: Bucket, base: number, i: number, n: number): void => {
      // Nudge the arc so the endpoints don't drop to 0 - the seeded panel
      // should still look like real traffic, not a bell that vanishes.
      const arc = 0.35 + 0.65 * Math.sin(((i + 0.5) / n) * Math.PI);
      const noise = ((i * 37) % 11) - 5;
      const render = Math.max(0, Math.round(base * arc + noise * 2));
      const rest = Math.max(0, Math.round(render * 0.35 + ((i * 13) % 5)));
      b.counts.render += render;
      b.counts.publish += Math.max(0, Math.round(rest * 0.15));
      b.counts.override += Math.max(0, Math.round(rest * 0.1));
      b.counts.conversation += Math.max(0, Math.round(rest * 0.55));
      b.counts['agent-event'] += Math.max(0, Math.round(rest * 0.2));
      b.total += render + rest;
    };
    for (let i = 0; i < this.hours.length; i++) {
      const bucket = this.hours[i];
      if (bucket) seedBucket(bucket, 22, i, this.hours.length);
    }
    for (let i = 0; i < this.days.length; i++) {
      const bucket = this.days[i];
      if (bucket) seedBucket(bucket, 480, i, this.days.length);
    }
  }
}

// Re-export the tuple for enumerations in tests.
export { ALL_KINDS };
