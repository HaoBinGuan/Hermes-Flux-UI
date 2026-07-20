import { describe, it, expect, beforeEach } from 'vitest';
import {
  RegistryClient,
  InMemoryManifestProvider,
  RegistryError,
  pickBestVersion,
} from '../src/index.js';
import type { ComponentManifest } from '@hermes-flux/protocol';

function mfst(name: string, version: string, extra: Partial<ComponentManifest> = {}): ComponentManifest {
  return {
    name,
    version,
    remoteEntry: `https://cdn.example.com/${name}/${version}/remoteEntry.js`,
    exposed: './Component',
    shared: {},
    propsSchema: {},
    permissions: [],
    ...extra,
  };
}

describe('InMemoryManifestProvider', () => {
  it('registers and lists versions', async () => {
    const p = new InMemoryManifestProvider();
    p.register(mfst('sales.metric-card', '1.0.0'));
    p.register(mfst('sales.metric-card', '1.0.3'));
    p.register(mfst('sales.metric-card', '2.0.0'));
    const list = await p.listVersions('sales.metric-card');
    expect(list.map((m) => m.version)).toEqual(['1.0.0', '1.0.3', '2.0.0']);
  });

  it('replaces same-version entries', async () => {
    const p = new InMemoryManifestProvider();
    p.register(mfst('x.y', '1.0.0', { propsSchema: { a: 1 } }));
    p.register(mfst('x.y', '1.0.0', { propsSchema: { a: 2 } }));
    const list = await p.listVersions('x.y');
    expect(list).toHaveLength(1);
    expect((list[0]!.propsSchema as { a: number }).a).toBe(2);
  });

  it('unknown component returns []', async () => {
    const p = new InMemoryManifestProvider();
    expect(await p.listVersions('nope')).toEqual([]);
  });

  it('registerAll works', () => {
    const p = new InMemoryManifestProvider();
    p.registerAll([mfst('a.b', '1.0.0'), mfst('a.b', '2.0.0'), mfst('c.d', '1.0.0')]);
    expect(p.size()).toBe(3);
  });

  it('clear empties', () => {
    const p = new InMemoryManifestProvider();
    p.register(mfst('a.b', '1.0.0'));
    p.clear();
    expect(p.size()).toBe(0);
  });
});

describe('pickBestVersion', () => {
  const versions = [mfst('x', '1.0.0'), mfst('x', '1.2.0'), mfst('x', '1.9.0'), mfst('x', '2.0.0')];

  it('resolves caret range', () => {
    expect(pickBestVersion(versions, '^1.0.0')?.version).toBe('1.9.0');
  });

  it('resolves tilde range', () => {
    expect(pickBestVersion(versions, '~1.2.0')?.version).toBe('1.2.0');
  });

  it('resolves exact version', () => {
    expect(pickBestVersion(versions, '2.0.0')?.version).toBe('2.0.0');
  });

  it('resolves >= range', () => {
    expect(pickBestVersion(versions, '>=1.2.0')?.version).toBe('2.0.0');
  });

  it('returns undefined when no match', () => {
    expect(pickBestVersion(versions, '^3.0.0')).toBeUndefined();
  });
});

describe('RegistryClient · resolve', () => {
  let provider: InMemoryManifestProvider;
  let client: RegistryClient;
  let clock: number;

  beforeEach(() => {
    provider = new InMemoryManifestProvider();
    provider.registerAll([
      mfst('sales.metric-card', '1.0.0'),
      mfst('sales.metric-card', '1.0.3'),
      mfst('sales.metric-card', '2.0.0'),
      mfst('chart.pie', '1.4.2'),
    ]);
    clock = 1_000_000;
    client = new RegistryClient({ provider, now: () => clock });
  });

  it('resolves ^1.0.0 to 1.0.3', async () => {
    const r = await client.resolve('sales.metric-card@^1.0.0');
    expect(r.manifest.version).toBe('1.0.3');
    expect(r.cached).toBe(false);
  });

  it('cache hits on second resolve', async () => {
    await client.resolve('sales.metric-card@^1.0.0');
    const r = await client.resolve('sales.metric-card@^1.0.0');
    expect(r.cached).toBe(true);
  });

  it('cache expires', async () => {
    client = new RegistryClient({ provider, cacheTtlMs: 100, now: () => clock });
    await client.resolve('sales.metric-card@^1.0.0');
    clock += 200;
    const r = await client.resolve('sales.metric-card@^1.0.0');
    expect(r.cached).toBe(false);
  });

  it('skipCache bypasses cache', async () => {
    await client.resolve('sales.metric-card@^1.0.0');
    const r = await client.resolve('sales.metric-card@^1.0.0', { skipCache: true });
    expect(r.cached).toBe(false);
  });

  it('rejects malformed ref', async () => {
    await expect(client.resolve('bogus')).rejects.toBeInstanceOf(RegistryError);
  });

  it('rejects unknown component', async () => {
    await expect(client.resolve('unknown.thing@^1.0.0')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects when range does not match', async () => {
    await expect(client.resolve('sales.metric-card@^99.0.0')).rejects.toMatchObject({ code: 'NO_MATCH' });
  });

  it('enforces denylist', async () => {
    client = new RegistryClient({ provider, denylist: ['sales.metric-card'] });
    await expect(client.resolve('sales.metric-card@^1.0.0')).rejects.toMatchObject({ code: 'DENIED' });
  });

  it('enforces allowlist', async () => {
    client = new RegistryClient({ provider, allowlist: ['chart.pie'] });
    await expect(client.resolve('sales.metric-card@^1.0.0')).rejects.toMatchObject({
      code: 'NOT_ALLOWLISTED',
    });
    const r = await client.resolve('chart.pie@^1.0.0');
    expect(r.manifest.version).toBe('1.4.2');
  });

  it('denylist wins over allowlist', async () => {
    client = new RegistryClient({
      provider,
      allowlist: ['sales.metric-card'],
      denylist: ['sales.metric-card'],
    });
    await expect(client.resolve('sales.metric-card@^1.0.0')).rejects.toMatchObject({ code: 'DENIED' });
  });

  it('cache is tenant-scoped', async () => {
    await client.resolve('sales.metric-card@^1.0.0', { tenant: 'A' });
    // Verify peek returns for tenant A but not tenant B.
    expect(client.peek('sales.metric-card@^1.0.0', 'A')?.version).toBe('1.0.3');
    expect(client.peek('sales.metric-card@^1.0.0', 'B')).toBeUndefined();
  });

  it('invalidate() clears cache', async () => {
    await client.resolve('sales.metric-card@^1.0.0');
    client.invalidate();
    const r = await client.resolve('sales.metric-card@^1.0.0');
    expect(r.cached).toBe(false);
  });

  it('LRU evicts oldest when cache full', async () => {
    client = new RegistryClient({ provider, cacheSize: 2, now: () => clock });
    await client.resolve('sales.metric-card@^1.0.0');
    await client.resolve('sales.metric-card@^2.0.0');
    await client.resolve('chart.pie@^1.0.0');
    // First insert should be evicted.
    expect(client.peek('sales.metric-card@^1.0.0')).toBeUndefined();
    expect(client.peek('chart.pie@^1.0.0')?.version).toBe('1.4.2');
  });

  it('cacheTtlMs=0 disables cache', async () => {
    client = new RegistryClient({ provider, cacheTtlMs: 0, now: () => clock });
    await client.resolve('sales.metric-card@^1.0.0');
    const r = await client.resolve('sales.metric-card@^1.0.0');
    expect(r.cached).toBe(false);
  });
});
