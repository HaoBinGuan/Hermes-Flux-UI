/**
 * Conversation persistence (A02-15) — a bounded on-disk store so chat
 * hosts can `POST /conversations` state and pick it back up on the next
 * `pnpm dev` restart. Real deployments would swap this for a DB; the
 * shape stays intentionally close.
 *
 * The write path is best-effort: if the filesystem is read-only or the
 * caller is a sandboxed unit test, the in-memory copy stays authoritative
 * and the process keeps running.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type ConversationMessage = {
  role: 'user' | 'assistant';
  text: string;
  at: string;
};

export interface ConversationRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ConversationMessage[];
}

export interface ConversationStoreOptions {
  /** Absolute or cwd-relative path for the JSON snapshot. */
  file?: string | null;
  /** Maximum number of conversations retained; older entries are dropped. */
  cap?: number;
}

const DEFAULT_CAP = 200;

function safeReadJson(file: string): Record<string, ConversationRecord> | null {
  try {
    if (!existsSync(file)) return null;
    const raw = readFileSync(file, 'utf-8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const out: Record<string, ConversationRecord> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const rec = v as ConversationRecord;
      if (rec && typeof rec.id === 'string' && Array.isArray(rec.messages)) {
        out[k] = rec;
      }
    }
    return out;
  } catch {
    return null;
  }
}

function safeWriteJson(file: string, data: Record<string, ConversationRecord>): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export class ConversationStore {
  private readonly file: string | null;
  private readonly cap: number;
  private store: Map<string, ConversationRecord>;

  constructor(opts: ConversationStoreOptions = {}) {
    this.file = opts.file ?? null;
    this.cap = opts.cap ?? DEFAULT_CAP;
    this.store = new Map();
    if (this.file) {
      const initial = safeReadJson(this.file);
      if (initial) {
        for (const [id, rec] of Object.entries(initial)) this.store.set(id, rec);
      }
    }
  }

  upsert(record: ConversationRecord): ConversationRecord {
    this.store.set(record.id, record);
    // Cap: drop oldest entries (Map preserves insertion order).
    while (this.store.size > this.cap) {
      const first = this.store.keys().next().value;
      if (!first) break;
      this.store.delete(first);
    }
    this.persist();
    return record;
  }

  get(id: string): ConversationRecord | undefined {
    return this.store.get(id);
  }

  list(): ConversationRecord[] {
    return Array.from(this.store.values()).sort((a, b) =>
      a.updatedAt < b.updatedAt ? 1 : -1,
    );
  }

  size(): number {
    return this.store.size;
  }

  /** Best-effort disk flush; safe to call after every mutation. */
  private persist(): void {
    if (!this.file) return;
    const dump: Record<string, ConversationRecord> = {};
    for (const [k, v] of this.store) dump[k] = v;
    safeWriteJson(this.file, dump);
  }

  /** Test helper — replaces disk snapshot with the given payload. */
  __replaceForTest(records: ConversationRecord[]): void {
    this.store.clear();
    for (const r of records) this.store.set(r.id, r);
    this.persist();
  }
}
