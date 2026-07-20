/**
 * Dev Override Service (S-16) — an in-process, disk-backed registry of
 * local `remoteEntry` URLs the gateway advertises to hosts that opt into
 * the override channel. Backs the CLI `hermes-flux dev-override
 * register/list/remove` verbs (E-06) and the gateway HTTP endpoints
 * `/dev-override/*`.
 *
 * We intentionally do not fetch or execute the remote entry — that
 * happens in the browser via sdk-card-loader (P-18, not yet built). This
 * store is the source of truth for "which local remoteEntry is winning
 * over which registry-published version at this moment".
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface DevOverrideEntry {
  id: string;
  component: string;
  local: string;
  version?: string;
  createdAt: string;
  updatedAt: string;
  by?: string;
}

export interface DevOverrideStoreOptions {
  file?: string | null;
  cap?: number;
}

function safeRead(file: string): DevOverrideEntry[] | null {
  try {
    if (!existsSync(file)) return null;
    const raw = readFileSync(file, 'utf-8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (e: unknown): e is DevOverrideEntry =>
        !!e &&
        typeof e === 'object' &&
        typeof (e as DevOverrideEntry).id === 'string' &&
        typeof (e as DevOverrideEntry).component === 'string' &&
        typeof (e as DevOverrideEntry).local === 'string',
    );
  } catch {
    return null;
  }
}

function safeWrite(file: string, data: unknown): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export class DevOverrideStore {
  private readonly file: string | null;
  private readonly cap: number;
  private items: DevOverrideEntry[] = [];

  constructor(opts: DevOverrideStoreOptions = {}) {
    this.file = opts.file ?? null;
    this.cap = opts.cap ?? 100;
    if (this.file) {
      const initial = safeRead(this.file);
      if (initial) this.items = initial;
    }
  }

  register(component: string, local: string, opts: { version?: string; by?: string } = {}): DevOverrideEntry {
    if (!component) throw new Error('dev-override.register: component required');
    if (!local) throw new Error('dev-override.register: local required');
    const now = new Date().toISOString();
    const existing = this.items.find((e) => e.component === component);
    if (existing) {
      existing.local = local;
      existing.updatedAt = now;
      if (opts.version !== undefined) existing.version = opts.version;
      if (opts.by !== undefined) existing.by = opts.by;
      this.persist();
      return existing;
    }
    const record: DevOverrideEntry = {
      id: `ovr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      component,
      local,
      createdAt: now,
      updatedAt: now,
    };
    if (opts.version !== undefined) record.version = opts.version;
    if (opts.by !== undefined) record.by = opts.by;
    this.items.unshift(record);
    if (this.items.length > this.cap) this.items.length = this.cap;
    this.persist();
    return record;
  }

  list(): DevOverrideEntry[] {
    return this.items;
  }

  find(id: string): DevOverrideEntry | undefined {
    return this.items.find((e) => e.id === id);
  }

  findByComponent(component: string): DevOverrideEntry | undefined {
    return this.items.find((e) => e.component === component);
  }

  remove(id: string): { ok: true; removed: DevOverrideEntry } | { ok: false; error: string } {
    const idx = this.items.findIndex((e) => e.id === id);
    if (idx < 0) return { ok: false, error: 'not found' };
    const [removed] = this.items.splice(idx, 1);
    this.persist();
    return { ok: true, removed: removed as DevOverrideEntry };
  }

  size(): number {
    return this.items.length;
  }

  private persist(): void {
    if (!this.file) return;
    safeWrite(this.file, this.items);
  }
}
