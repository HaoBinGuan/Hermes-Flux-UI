import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DevOverrideStore } from '../src/dev-override-store.js';

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'flux-ovr-'));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('DevOverrideStore', () => {
  it('register + find + list', () => {
    const s = new DevOverrideStore({ file: join(tmp, 'o.json') });
    const e = s.register('sales.metric-card', 'http://localhost:3101/remoteEntry.js', {
      version: '1.0.4-dev',
      by: 'zeus',
    });
    expect(e.id).toMatch(/^ovr_/);
    expect(s.list()).toHaveLength(1);
    expect(s.findByComponent('sales.metric-card')?.local).toBe(
      'http://localhost:3101/remoteEntry.js',
    );
  });

  it('re-register on the same component updates in place', () => {
    const s = new DevOverrideStore();
    const a = s.register('chart.pie', 'http://a/re.js');
    const b = s.register('chart.pie', 'http://b/re.js', { version: '2.0.0-canary' });
    expect(s.size()).toBe(1);
    expect(b.id).toBe(a.id);
    expect(b.local).toBe('http://b/re.js');
    expect(b.version).toBe('2.0.0-canary');
  });

  it('remove by id returns the removed entry', () => {
    const s = new DevOverrideStore();
    const rec = s.register('x.card', 'http://a/re.js');
    const removed = s.remove(rec.id);
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(removed.removed.component).toBe('x.card');
    expect(s.size()).toBe(0);
  });

  it('remove(unknown) → not found', () => {
    const s = new DevOverrideStore();
    const r = s.remove('ovr_missing');
    expect(r.ok).toBe(false);
  });

  it('persists + reloads on construct', () => {
    const file = join(tmp, 'p.json');
    const s1 = new DevOverrideStore({ file });
    s1.register('sales.order-list', 'http://a/re.js');
    expect(existsSync(file)).toBe(true);
    const s2 = new DevOverrideStore({ file });
    expect(s2.findByComponent('sales.order-list')).toBeDefined();
  });

  it('ignores a corrupt disk snapshot', () => {
    const file = join(tmp, 'bad.json');
    writeFileSync(file, '{not-json');
    const s = new DevOverrideStore({ file });
    expect(s.size()).toBe(0);
    s.register('x.card', 'http://a/re.js');
    const raw = readFileSync(file, 'utf-8');
    expect(raw).toContain('x.card');
  });

  it('throws when component/local missing', () => {
    const s = new DevOverrideStore();
    expect(() => s.register('', 'http://x')).toThrow(/component required/);
    expect(() => s.register('x', '')).toThrow(/local required/);
  });
});
