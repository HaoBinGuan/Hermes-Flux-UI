import { describe, it, expect } from 'vitest';
import { PublishStore, TRANSITIONS } from '../src/publish-store.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/**
 * Unit coverage for the extracted publish-store (S-15). These tests exercise
 * the transition graph without any HTTP surface so the state-machine can be
 * evolved independently of the gateway wiring.
 */
describe('PublishStore', () => {
  const seed = () => ({
    source: 'studio' as const,
    submittedAt: '2026-07-18T00:00:00.000Z',
    title: 'demo',
    nodes: 1,
    page: { nodes: [], layout: 'grid' },
  });

  it('push assigns id + submitted state + one-entry history', () => {
    const s = new PublishStore();
    const e = s.push(seed());
    expect(e.id).toMatch(/^sub_/);
    expect(e.state).toBe('submitted');
    expect(e.history).toHaveLength(1);
    expect(e.history[0]!.state).toBe('submitted');
    expect(s.list()).toHaveLength(1);
    expect(s.find(e.id)?.id).toBe(e.id);
  });

  it('lists newest-first and caps at 50', () => {
    const s = new PublishStore();
    for (let i = 0; i < 55; i++) s.push({ ...seed(), title: `t${i}` });
    const items = s.list();
    expect(items).toHaveLength(50);
    expect(items[0]!.title).toBe('t54');
  });

  it('walks the happy path submitted → reviewing → approved → published', () => {
    const s = new PublishStore();
    const e = s.push(seed());
    const r = s.transition(e.id, 'reviewing');
    expect('error' in r).toBe(false);
    const a = s.transition(e.id, 'approved');
    expect('error' in a).toBe(false);
    const p = s.transition(e.id, 'published');
    expect('error' in p).toBe(false);
    const final = s.find(e.id)!;
    expect(final.state).toBe('published');
    expect(final.history.map((h) => h.state)).toEqual([
      'submitted',
      'reviewing',
      'approved',
      'published',
    ]);
  });

  it('supports the rejected → reviewing loop', () => {
    const s = new PublishStore();
    const e = s.push(seed());
    s.transition(e.id, 'reviewing');
    const rej = s.transition(e.id, 'rejected', 'needs work');
    expect('error' in rej).toBe(false);
    expect((rej as { state: string }).state).toBe('rejected');
    const back = s.transition(e.id, 'reviewing');
    expect('error' in back).toBe(false);
    expect(s.find(e.id)!.state).toBe('reviewing');
    // reason must be captured in history
    const rejHistory = s.find(e.id)!.history.find((h) => h.state === 'rejected');
    expect(rejHistory?.reason).toBe('needs work');
  });

  it('rejects illegal transitions with an error', () => {
    const s = new PublishStore();
    const e = s.push(seed());
    const r = s.transition(e.id, 'published');
    expect('error' in r).toBe(true);
    // Terminal: published has no outgoing edges
    s.transition(e.id, 'reviewing');
    s.transition(e.id, 'approved');
    s.transition(e.id, 'published');
    const stuck = s.transition(e.id, 'reviewing');
    expect('error' in stuck).toBe(true);
  });

  it('returns not-found for unknown ids', () => {
    const s = new PublishStore();
    const r = s.transition('sub_missing', 'reviewing');
    expect(r).toEqual({ error: 'not found' });
    expect(s.find('sub_missing')).toBeUndefined();
  });

  it('TRANSITIONS graph is closed under listed edges', () => {
    // published is a terminal state (no outgoing edges).
    expect(TRANSITIONS.published).toEqual([]);
    // every state we list as a target must itself be a key.
    const keys = new Set(Object.keys(TRANSITIONS));
    for (const targets of Object.values(TRANSITIONS)) {
      for (const t of targets) expect(keys.has(t)).toBe(true);
    }
  });

  it('persists submissions to disk and reloads on construct (S-15)', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'flux-pub-'));
    try {
      const file = join(tmp, 'p.json');
      const s1 = new PublishStore({ file });
      const rec = s1.push(seed());
      const advanced = s1.transition(rec.id, 'reviewing');
      expect('id' in advanced).toBe(true);
      // Fresh instance reads the same file.
      const s2 = new PublishStore({ file });
      expect(s2.size()).toBe(1);
      const roundtrip = s2.find(rec.id);
      expect(roundtrip?.state).toBe('reviewing');
      expect(roundtrip?.history.length).toBe(2);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ignores a corrupt disk snapshot (S-15)', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'flux-pub-bad-'));
    try {
      const file = join(tmp, 'bad.json');
      writeFileSync(file, '{not-json', 'utf-8');
      const s = new PublishStore({ file });
      expect(s.size()).toBe(0);
      // still writable
      s.push(seed());
      expect(s.size()).toBe(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('honors cap option', () => {
    const s = new PublishStore({ cap: 3 });
    for (let i = 0; i < 5; i += 1) s.push(seed());
    expect(s.size()).toBe(3);
  });
});
