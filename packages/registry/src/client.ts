import { maxSatisfying, valid } from 'semver';
import { parseComponentRef, type ComponentManifest } from '@hermes-flux/protocol';
import { RegistryError, type RegistryClientOptions, type ResolveOptions, type ResolvedComponent } from './types.js';

interface CacheEntry {
  ref: string;
  manifest: ComponentManifest;
  expiresAt: number;
}

/**
 * RegistryClient · resolves componentRef → concrete ComponentManifest.
 *
 * Enforces allow/deny lists (platform safety) + caches results (LRU-ish).
 */
export class RegistryClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly maxCache: number;
  private readonly ttl: number;
  private readonly now: () => number;

  constructor(private readonly opts: RegistryClientOptions) {
    this.maxCache = opts.cacheSize ?? 128;
    this.ttl = opts.cacheTtlMs ?? 60_000;
    this.now = opts.now ?? (() => Date.now());
  }

  /** Expose the underlying provider so integrations (HTTP registry) can
   * enumerate manifests without going through resolve. */
  get provider() {
    return this.opts.provider;
  }

  /** Resolve a ref like "sales.metric-card@^1.0.0" to a concrete manifest. */
  async resolve(ref: string, opts: ResolveOptions = {}): Promise<ResolvedComponent> {
    const parsed = parseComponentRef(ref);
    if (!parsed) throw new RegistryError('BAD_REF', `Malformed component ref: ${ref}`);
    const { name, range } = parsed;

    // Deny always wins.
    if (this.opts.denylist?.includes(name)) {
      throw new RegistryError('DENIED', `Component "${name}" is on denylist`);
    }
    if (this.opts.allowlist && !this.opts.allowlist.includes(name)) {
      throw new RegistryError('NOT_ALLOWLISTED', `Component "${name}" is not allowlisted`);
    }

    // Cache check.
    if (!opts.skipCache && this.ttl > 0) {
      const hit = this.cache.get(this.cacheKey(ref, opts));
      if (hit && hit.expiresAt > this.now()) {
        return { manifest: hit.manifest, ref: hit.ref, cached: true };
      }
    }

    const versions = await this.opts.provider.listVersions(name, opts);
    if (versions.length === 0) {
      throw new RegistryError('NOT_FOUND', `No manifests for "${name}"`);
    }
    const chosen = pickBestVersion(versions, range);
    if (!chosen) {
      throw new RegistryError(
        'NO_MATCH',
        `No version of "${name}" satisfies range "${range}" (available: ${versions.map((v) => v.version).join(', ')})`,
      );
    }
    // Cache.
    if (this.ttl > 0) this.putCache(this.cacheKey(ref, opts), { ref, manifest: chosen, expiresAt: this.now() + this.ttl });
    return { manifest: chosen, ref, cached: false };
  }

  /** Clear entire cache (e.g. on tenant change). */
  invalidate(): void {
    this.cache.clear();
  }

  /** Peek cache without touching provider. */
  peek(ref: string, tenant?: string): ComponentManifest | undefined {
    const hit = this.cache.get(this.cacheKey(ref, { ...(tenant ? { tenant } : {}) }));
    return hit && hit.expiresAt > this.now() ? hit.manifest : undefined;
  }

  private cacheKey(ref: string, opts: ResolveOptions): string {
    return `${opts.tenant ?? '_'}::${ref}`;
  }

  private putCache(key: string, value: CacheEntry): void {
    if (this.cache.size >= this.maxCache) {
      // Evict oldest inserted key (Map preserves insertion order).
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
  }
}

/**
 * Pick the highest version matching the range. Falls back to plain valid
 * version equality when range is not a semver range.
 */
export function pickBestVersion(
  versions: ComponentManifest[],
  range: string,
): ComponentManifest | undefined {
  const versionList = versions.map((v) => v.version);
  const exact = valid(range);
  if (exact) {
    return versions.find((v) => v.version === exact);
  }
  const best = maxSatisfying(versionList, range, { includePrerelease: false });
  if (!best) return undefined;
  return versions.find((v) => v.version === best);
}
