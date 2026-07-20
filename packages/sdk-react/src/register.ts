import type { FluxReactComponent } from './types.js';

/**
 * Local component registry (independent of the manifest RegistryClient).
 *
 * Manifest registry answers *"which version of component X should load"*.
 * This local registry answers *"once loaded, which React component impl
 * to render"*. Bundled / statically imported components register here at
 * app startup; MF-loaded components register after dynamic import.
 */
class LocalComponentRegistry {
  private map = new Map<string, FluxReactComponent>();

  register(name: string, impl: FluxReactComponent): void {
    this.map.set(name, impl);
  }

  registerAll(entries: Record<string, FluxReactComponent>): void {
    for (const [name, impl] of Object.entries(entries)) this.register(name, impl);
  }

  get(name: string): FluxReactComponent | undefined {
    return this.map.get(name);
  }

  has(name: string): boolean {
    return this.map.has(name);
  }

  size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  keys(): string[] {
    return Array.from(this.map.keys());
  }
}

/** Global default registry. Apps can create their own instance instead. */
export const localComponents = new LocalComponentRegistry();

export { LocalComponentRegistry };

/** Sugar: register a component and return it (fluent). */
export function registerComponent<TProps extends Record<string, unknown>>(
  name: string,
  impl: FluxReactComponent<TProps>,
): FluxReactComponent<TProps> {
  localComponents.register(name, impl as unknown as FluxReactComponent);
  return impl;
}
