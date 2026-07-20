import type { z } from 'zod';
import { safeParseUINode, type UINode } from '@hermes-flux/protocol';
import { RegistryError, type RegistryClient } from '@hermes-flux/registry';

export type ValidationIssueCode =
  | 'DSL_SCHEMA'
  | 'COMPONENT_UNKNOWN'
  | 'COMPONENT_DENIED'
  | 'VERSION_MISS'
  | 'PROPS_SCHEMA';

export interface ValidationIssue {
  code: ValidationIssueCode;
  message: string;
  path?: string;
}

export type ValidationOutcome =
  | { ok: true; node: UINode; resolvedVersion?: string }
  | { ok: false; issues: ValidationIssue[] };

/** Zod-shape check → registry resolve → propsSchema check. */
export async function validateNode(
  input: unknown,
  registry?: RegistryClient,
): Promise<ValidationOutcome> {
  const shape = safeParseUINode(input);
  if (!shape.ok) {
    return {
      ok: false,
      issues: shape.issues.map((issue) => ({
        code: 'DSL_SCHEMA' as const,
        message: issue.message,
        ...(issue.path.length > 0 ? { path: issue.path.join('.') } : {}),
      })),
    };
  }
  const node = shape.node;

  if (!registry) return { ok: true, node };

  const ref = `${node.component}@${node.versionRange}`;
  try {
    const resolved = await registry.resolve(ref);
    const propsIssues = validatePropsAgainstManifest(node.props, resolved.manifest.propsSchema);
    if (propsIssues.length > 0) return { ok: false, issues: propsIssues };
    return { ok: true, node, resolvedVersion: resolved.manifest.version };
  } catch (err) {
    if (err instanceof RegistryError) {
      const code: ValidationIssueCode =
        err.code === 'DENIED' || err.code === 'NOT_ALLOWLISTED'
          ? 'COMPONENT_DENIED'
          : err.code === 'NO_MATCH'
            ? 'VERSION_MISS'
            : 'COMPONENT_UNKNOWN';
      return { ok: false, issues: [{ code, message: err.message }] };
    }
    return {
      ok: false,
      issues: [{ code: 'COMPONENT_UNKNOWN', message: err instanceof Error ? err.message : String(err) }],
    };
  }
}

/**
 * Lightweight propsSchema check. Component manifests may carry a Zod schema,
 * a plain JSON schema, or `undefined`. We reject non-object props always, and
 * run Zod when the manifest exposes a Zod-shaped `safeParse`.
 */
function validatePropsAgainstManifest(
  props: Record<string, unknown>,
  propsSchema: unknown,
): ValidationIssue[] {
  if (props === null || typeof props !== 'object') {
    return [{ code: 'PROPS_SCHEMA', message: 'props must be an object' }];
  }
  if (isZodLike(propsSchema)) {
    const r = (propsSchema as z.ZodTypeAny).safeParse(props);
    if (!r.success) {
      return r.error.issues.map((issue) => ({
        code: 'PROPS_SCHEMA' as const,
        message: issue.message,
        ...(issue.path.length > 0 ? { path: issue.path.join('.') } : {}),
      }));
    }
  }
  return [];
}

function isZodLike(candidate: unknown): candidate is z.ZodTypeAny {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof (candidate as { safeParse?: unknown }).safeParse === 'function'
  );
}
