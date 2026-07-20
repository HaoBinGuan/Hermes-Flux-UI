import type { ComponentManifest } from '@hermes-flux/protocol';

export interface ResolveOptions {
  /** Optional tenant scope. Provider may filter. */
  tenant?: string;
  /** Skip cache lookup this call. */
  skipCache?: boolean;
}

export interface ManifestProvider {
  /**
   * List all versions of a component visible to the caller.
   * Provider MAY filter by tenant.
   */
  listVersions(name: string, opts?: ResolveOptions): Promise<ComponentManifest[]>;
}

export interface RegistryClientOptions {
  provider: ManifestProvider;
  /** Optional allowlist – if provided, only these components resolve. */
  allowlist?: string[];
  /** Optional denylist – always wins over allowlist. */
  denylist?: string[];
  /** LRU cache max size. Default 128. */
  cacheSize?: number;
  /** Cache TTL in ms. Default 60_000. Set 0 to disable. */
  cacheTtlMs?: number;
  /** Deterministic clock for tests. */
  now?: () => number;
}

export interface ResolvedComponent {
  manifest: ComponentManifest;
  ref: string;
  cached: boolean;
}

export class RegistryError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'RegistryError';
    this.code = code;
  }
}
