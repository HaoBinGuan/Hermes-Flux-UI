import type { ComponentManifest } from '@hermes-flux/protocol';
import type { ManifestProvider, ResolveOptions } from './types.js';

/**
 * In-memory ManifestProvider — good for tests, local dev, and preview
 * environments where the registry is bundled with the app.
 */
export class InMemoryManifestProvider implements ManifestProvider {
  private byName = new Map<string, ComponentManifest[]>();

  register(manifest: ComponentManifest): void {
    const list = this.byName.get(manifest.name) ?? [];
    // Replace same-version entries.
    const filtered = list.filter((m) => m.version !== manifest.version);
    filtered.push(manifest);
    this.byName.set(manifest.name, filtered);
  }

  registerAll(manifests: ComponentManifest[]): void {
    for (const m of manifests) this.register(m);
  }

  async listVersions(name: string, _opts?: ResolveOptions): Promise<ComponentManifest[]> {
    return this.byName.get(name) ?? [];
  }

  size(): number {
    let n = 0;
    for (const v of this.byName.values()) n += v.length;
    return n;
  }

  /** Flat list of every registered manifest (all versions). */
  list(): ComponentManifest[] {
    const out: ComponentManifest[] = [];
    for (const v of this.byName.values()) out.push(...v);
    return out;
  }

  clear(): void {
    this.byName.clear();
  }
}
