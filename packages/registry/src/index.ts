/**
 * @hermes-flux/registry · Entry
 *
 * Resolves componentRef strings (e.g. "sales.metric-card@^1.0.0") into
 * concrete ComponentManifest entries, with:
 *   - semver range resolution
 *   - allowlist / denylist enforcement
 *   - LRU caching of resolved manifests
 *   - pluggable ManifestProvider (registry.json, HTTP API, in-memory)
 *
 * This is a *client-side* registry adapter. The authoritative registry
 * lives in the platform Gateway.
 */
export * from './types.js';
export * from './client.js';
export * from './memory-provider.js';
