/**
 * Component Registry types
 *
 * A Card resolves a componentName (semver range) → concrete version → remoteEntry URL.
 * Registry is versioned and controlled by the platform; the client never trusts raw remoteEntry.
 */
import { z } from 'zod';

export const ComponentRefSchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9]*(?:[.-][a-z][a-z0-9]*)+@(\^|~)?\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/,
    'Component ref must match "<namespace>.<name>@<semver>", e.g. "sales.metric-card@^1.0.0"',
  );

export const ComponentManifestSchema = z.object({
  name: z.string(),
  version: z.string(),
  remoteEntry: z.string().url(),
  exposed: z.string().default('./Component'),
  shared: z.record(z.string()).default({}),
  propsSchema: z.unknown(),
  eventsSchema: z.unknown().optional(),
  builderConfig: z.unknown().optional(),
  permissions: z.array(z.string()).default([]),
  sizeBytes: z.number().int().nonnegative().optional(),
  publishedAt: z.string().datetime().optional(),
});

export type ComponentManifest = z.infer<typeof ComponentManifestSchema>;
export type ComponentRef = z.infer<typeof ComponentRefSchema>;

/**
 * Parse "sales.metric-card@^1.0.0" → { name, range }.
 * Returns null if malformed.
 */
export function parseComponentRef(ref: string): { name: string; range: string } | null {
  const at = ref.lastIndexOf('@');
  if (at < 0) return null;
  const name = ref.slice(0, at);
  const range = ref.slice(at + 1);
  if (!name || !range) return null;
  return { name, range };
}
