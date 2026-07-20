/**
 * SchemaStore · disk-backed catalog of Studio-exported `PageSchema` payloads
 * (S-14). Each schema is stored under a stable `sch_<slug>_<rand>` id along
 * with the raw JSON, a creation timestamp, and an optional label from the
 * submitter. The store powers three gateway endpoints:
 *
 *   POST  /schemas            save a new schema
 *   GET   /schemas            list all
 *   GET   /schemas/:id        fetch by id
 *   DELETE /schemas/:id       remove
 *
 * The Studio "导出 JSON" flow may optionally push to this store instead of
 * copying to the clipboard, so multiple developers on the same machine can
 * share saved layouts. The CLI (`hermes-flux schema list/get/save`) is a
 * companion for scripted usage.
 *
 * File layout mirrors `PublishStore` / `ConversationStore`: an in-memory map
 * mirrored to a single JSON file with a soft cap; broken files are
 * gracefully ignored so the process still boots.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface StoredSchema {
  id: string;
  label: string;
  createdAt: string;
  source: 'studio' | 'studio-biz' | 'cli' | 'other';
  nodeCount: number;
  layout?: string;
  page: unknown;
}

export interface SchemaStoreOptions {
  /** Disk file path; `null` = in-memory only. */
  file?: string | null;
  /** Cap total number of stored schemas (default 200). */
  cap?: number;
  /** Injectable id generator for tests. */
  idFactory?: (label: string) => string;
}

const DEFAULT_CAP = 200;

function slugify(label: string): string {
  const s = (label || 'schema')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'schema';
}

function defaultId(label: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `sch_${slugify(label).slice(0, 16)}_${rand}`;
}

function safeReadJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

function safeWriteJson(file: string, value: unknown): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(value, null, 2), 'utf-8');
  } catch {
    /* best-effort */
  }
}

export class SchemaStore {
  private readonly file: string | null;
  private readonly cap: number;
  private readonly idFactory: (label: string) => string;
  private items: StoredSchema[] = [];

  constructor(opts: SchemaStoreOptions = {}) {
    this.file = opts.file ?? null;
    this.cap = Math.max(1, opts.cap ?? DEFAULT_CAP);
    this.idFactory = opts.idFactory ?? defaultId;
    if (this.file && existsSync(this.file)) {
      const raw = safeReadJson(this.file);
      if (raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)) {
        this.items = ((raw as { items: unknown[] }).items).filter(
          (x) => x && typeof x === 'object' && typeof (x as StoredSchema).id === 'string',
        ) as StoredSchema[];
      }
    }
  }

  size(): number {
    return this.items.length;
  }

  save(input: {
    label?: string;
    source?: StoredSchema['source'];
    page: unknown;
  }): StoredSchema {
    const label = input.label && input.label.trim() ? input.label.trim() : '未命名 schema';
    const page = input.page as { nodes?: unknown[]; layout?: unknown } | null;
    const nodes = Array.isArray(page?.nodes) ? (page!.nodes as unknown[]) : [];
    const layout = typeof page?.layout === 'string' ? (page!.layout as string) : undefined;
    const entry: StoredSchema = {
      id: this.idFactory(label),
      label,
      createdAt: new Date().toISOString(),
      source: input.source ?? 'other',
      nodeCount: nodes.length,
      page: input.page,
    };
    if (layout !== undefined) entry.layout = layout;
    this.items = [entry, ...this.items].slice(0, this.cap);
    this.flush();
    return entry;
  }

  find(id: string): StoredSchema | null {
    return this.items.find((it) => it.id === id) ?? null;
  }

  list(): StoredSchema[] {
    return [...this.items];
  }

  remove(id: string): { ok: true; removed: StoredSchema } | { ok: false; error: string } {
    const idx = this.items.findIndex((it) => it.id === id);
    if (idx < 0) return { ok: false, error: 'not found' };
    const removed = this.items[idx];
    if (!removed) return { ok: false, error: 'not found' };
    this.items.splice(idx, 1);
    this.flush();
    return { ok: true, removed };
  }

  private flush(): void {
    if (this.file) safeWriteJson(this.file, { items: this.items });
  }
}
