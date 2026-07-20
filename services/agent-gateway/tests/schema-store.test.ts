import { describe, it, expect } from 'vitest';
import { SchemaStore } from '../src/schema-store.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/**
 * Unit coverage for the S-14 SchemaStore. Uses a mock id factory so ids are
 * deterministic across tests.
 */
describe('SchemaStore', () => {
  const page = (n = 1) => ({
    nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, component: 'sales.metric-card' })),
    layout: 'grid',
  });

  it('save assigns id + createdAt + nodeCount', () => {
    let counter = 0;
    const s = new SchemaStore({ idFactory: () => `sch_${++counter}` });
    const rec = s.save({ label: '销售看板', source: 'studio', page: page(3) });
    expect(rec.id).toBe('sch_1');
    expect(rec.nodeCount).toBe(3);
    expect(rec.layout).toBe('grid');
    expect(rec.source).toBe('studio');
    expect(rec.createdAt).toMatch(/T.*Z$/);
    expect(s.size()).toBe(1);
  });

  it('list is newest-first', () => {
    let counter = 0;
    const s = new SchemaStore({ idFactory: () => `sch_${++counter}` });
    s.save({ label: 'a', page: page() });
    s.save({ label: 'b', page: page() });
    const list = s.list();
    expect(list.map((r) => r.label)).toEqual(['b', 'a']);
  });

  it('cap trims oldest', () => {
    let counter = 0;
    const s = new SchemaStore({ cap: 2, idFactory: () => `sch_${++counter}` });
    s.save({ label: '1', page: page() });
    s.save({ label: '2', page: page() });
    s.save({ label: '3', page: page() });
    expect(s.list().map((r) => r.label)).toEqual(['3', '2']);
  });

  it('find + remove behave as expected', () => {
    const s = new SchemaStore({ idFactory: () => 'sch_x' });
    const rec = s.save({ label: '待删', page: page() });
    expect(s.find(rec.id)).toBeTruthy();
    const r = s.remove(rec.id);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.removed.id).toBe(rec.id);
    expect(s.find(rec.id)).toBeNull();
    // Second remove is 404.
    const r2 = s.remove(rec.id);
    expect(r2.ok).toBe(false);
  });

  it('persists to disk and reads back through a fresh instance', () => {
    const dir = mkdtempSync(join(tmpdir(), 'schema-store-'));
    const file = join(dir, 'schemas.json');
    let counter = 0;
    const s = new SchemaStore({ file, idFactory: () => `sch_p${++counter}` });
    s.save({ label: '持久化', source: 'studio', page: page(2) });
    const s2 = new SchemaStore({ file });
    expect(s2.size()).toBe(1);
    expect(s2.list()[0]!.label).toBe('持久化');
    rmSync(dir, { recursive: true });
  });

  it('gracefully ignores broken disk files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'schema-store-'));
    const file = join(dir, 'schemas.json');
    writeFileSync(file, '<<not-json>>', 'utf-8');
    const s = new SchemaStore({ file });
    expect(s.size()).toBe(0);
    rmSync(dir, { recursive: true });
  });

  it('save without an explicit label falls back to a placeholder', () => {
    const s = new SchemaStore({ idFactory: () => 'sch_y' });
    const rec = s.save({ page: page() });
    expect(rec.label).toBe('未命名 schema');
  });
});
