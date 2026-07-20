import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ConversationStore } from '../src/conversations-store.js';

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'flux-conv-'));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('ConversationStore', () => {
  it('upsert + get + list round-trip', () => {
    const s = new ConversationStore({ file: join(tmp, 'c.json') });
    s.upsert({
      id: 'a',
      title: 'A',
      createdAt: '2026-07-18T00:00:00Z',
      updatedAt: '2026-07-18T00:00:01Z',
      messages: [{ role: 'user', text: 'hi', at: '2026-07-18T00:00:00Z' }],
    });
    expect(s.get('a')?.title).toBe('A');
    expect(s.list()).toHaveLength(1);
  });

  it('persists to disk and reloads on construct', () => {
    const file = join(tmp, 'p.json');
    const s1 = new ConversationStore({ file });
    s1.upsert({
      id: 'x',
      title: 'persisted',
      createdAt: '2026-07-18T00:00:00Z',
      updatedAt: '2026-07-18T00:00:01Z',
      messages: [],
    });
    expect(existsSync(file)).toBe(true);
    const s2 = new ConversationStore({ file });
    expect(s2.get('x')?.title).toBe('persisted');
  });

  it('caps the store at `cap` entries', () => {
    const s = new ConversationStore({ file: join(tmp, 'cap.json'), cap: 3 });
    for (let i = 0; i < 5; i += 1) {
      s.upsert({
        id: `c${i}`,
        title: `T${i}`,
        createdAt: `2026-07-18T00:00:0${i}Z`,
        updatedAt: `2026-07-18T00:00:0${i}Z`,
        messages: [],
      });
    }
    expect(s.size()).toBe(3);
  });

  it('gracefully ignores a corrupt snapshot file', () => {
    const file = join(tmp, 'bad.json');
    writeFileSync(file, '{not json');
    const s = new ConversationStore({ file });
    expect(s.size()).toBe(0);
    // still writable after recovery
    s.upsert({
      id: 'r',
      title: 'recovered',
      createdAt: '2026-07-18T00:00:00Z',
      updatedAt: '2026-07-18T00:00:01Z',
      messages: [],
    });
    expect(JSON.parse(readFileSync(file, 'utf-8'))['r'].title).toBe('recovered');
  });

  it('runs in-memory when no file is provided', () => {
    const s = new ConversationStore();
    s.upsert({
      id: 'mem',
      title: 'M',
      createdAt: '2026-07-18T00:00:00Z',
      updatedAt: '2026-07-18T00:00:00Z',
      messages: [],
    });
    expect(s.get('mem')?.title).toBe('M');
  });

  it('list orders by updatedAt descending', () => {
    const s = new ConversationStore();
    s.upsert({ id: 'a', title: 'A', createdAt: 't1', updatedAt: '2026-07-18T00:00:00Z', messages: [] });
    s.upsert({ id: 'b', title: 'B', createdAt: 't2', updatedAt: '2026-07-18T00:00:02Z', messages: [] });
    s.upsert({ id: 'c', title: 'C', createdAt: 't3', updatedAt: '2026-07-18T00:00:01Z', messages: [] });
    expect(s.list().map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });
});
