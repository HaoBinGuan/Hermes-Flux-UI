/**
 * Review Publish state machine (S-15) + Studio/-biz submission store.
 * Optionally disk-backed via `PublishStoreOptions.file` — matches the
 * pattern used by `ConversationStore`. The transition graph itself is
 * unit-testable without booting a socket server.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type SubmissionState =
  | 'submitted'
  | 'reviewing'
  | 'approved'
  | 'rejected'
  | 'published';

export interface SubmissionEntry {
  id: string;
  source: 'studio' | 'studio-biz';
  submittedAt: string;
  title?: string;
  /** Publish environment chosen in studio-biz (BIZ-37): 灰度 / 正式 / 草稿. */
  env?: 'canary' | 'production' | 'draft';
  nodes: number;
  layout?: string;
  page: unknown;
  state: SubmissionState;
  history: Array<{ state: SubmissionState; at: string; reason?: string }>;
}

export const TRANSITIONS: Record<SubmissionState, SubmissionState[]> = {
  submitted: ['reviewing', 'rejected'],
  reviewing: ['approved', 'rejected'],
  approved: ['published', 'rejected'],
  rejected: ['reviewing'],
  published: [],
};

export interface PublishStoreOptions {
  /** Absolute or cwd-relative path for the JSON snapshot. */
  file?: string | null;
  /** Maximum rows to keep; older entries are dropped. */
  cap?: number;
}

function safeReadJson<T>(file: string): T | null {
  try {
    if (!existsSync(file)) return null;
    const raw = readFileSync(file, 'utf-8');
    if (!raw.trim()) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(file: string, data: unknown): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export class PublishStore {
  private items: SubmissionEntry[] = [];
  private readonly file: string | null;
  private readonly cap: number;

  constructor(opts: PublishStoreOptions = {}) {
    this.file = opts.file ?? null;
    this.cap = opts.cap ?? 50;
    if (this.file) {
      const initial = safeReadJson<SubmissionEntry[]>(this.file);
      if (Array.isArray(initial)) {
        this.items = initial.filter(
          (r) => r && typeof r.id === 'string' && typeof r.state === 'string',
        );
      }
    }
  }

  push(entry: Omit<SubmissionEntry, 'id' | 'state' | 'history'>): SubmissionEntry {
    const record: SubmissionEntry = {
      id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      state: 'submitted',
      history: [{ state: 'submitted', at: entry.submittedAt }],
      ...entry,
    };
    this.items.unshift(record);
    if (this.items.length > this.cap) this.items.length = this.cap;
    this.persist();
    return record;
  }

  list(): SubmissionEntry[] {
    return this.items;
  }

  find(id: string): SubmissionEntry | undefined {
    return this.items.find((s) => s.id === id);
  }

  transition(id: string, next: SubmissionState, reason?: string):
    | SubmissionEntry
    | { error: string } {
    const idx = this.items.findIndex((s) => s.id === id);
    if (idx < 0) return { error: 'not found' };
    const item = this.items[idx]!;
    const legal = TRANSITIONS[item.state] ?? [];
    if (!legal.includes(next)) {
      return { error: `illegal transition ${item.state} → ${next}` };
    }
    const updated: SubmissionEntry = {
      ...item,
      state: next,
      history: [
        ...item.history,
        { state: next, at: new Date().toISOString(), ...(reason ? { reason } : {}) },
      ],
    };
    this.items[idx] = updated;
    this.persist();
    return updated;
  }

  size(): number {
    return this.items.length;
  }

  private persist(): void {
    if (!this.file) return;
    safeWriteJson(this.file, this.items);
  }
}
