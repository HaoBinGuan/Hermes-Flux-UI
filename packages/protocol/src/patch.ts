/**
 * JSON Patch (RFC 6902) helpers with strict validation.
 *
 * All ui.patch events must produce a valid Patch array. We wrap fast-json-patch
 * to give a typed, safe surface and better error messages.
 */
import fastJsonPatch from 'fast-json-patch';
import type { Operation } from 'fast-json-patch';
const { applyPatch } = fastJsonPatch;
import { z } from 'zod';
import { PatchValidationError } from './errors.js';

export const JsonPatchOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), path: z.string(), value: z.unknown() }),
  z.object({ op: z.literal('remove'), path: z.string() }),
  z.object({ op: z.literal('replace'), path: z.string(), value: z.unknown() }),
  z.object({ op: z.literal('move'), path: z.string(), from: z.string() }),
  z.object({ op: z.literal('copy'), path: z.string(), from: z.string() }),
  z.object({ op: z.literal('test'), path: z.string(), value: z.unknown() }),
]);

export const JsonPatchSchema = z.array(JsonPatchOpSchema).min(1).max(200);

export type JsonPatchOperation = z.infer<typeof JsonPatchOpSchema>;
export type JsonPatch = z.infer<typeof JsonPatchSchema>;
/** Convenience alias — a single JSON Patch RFC 6902 operation. */
export type JsonPatchOp = JsonPatchOperation;

export function validatePatch(input: unknown): JsonPatch {
  const parsed = JsonPatchSchema.safeParse(input);
  if (!parsed.success) {
    throw new PatchValidationError('Invalid JSON Patch shape', parsed.error.issues);
  }
  return parsed.data;
}

/**
 * Apply patch to a target document immutably.
 * @throws PatchValidationError when operation fails at runtime (e.g. bad path).
 */
export function applyPatchSafe<T>(target: T, patch: JsonPatch): T {
  try {
    const clone = structuredClone(target);
    const result = applyPatch(clone, patch as unknown as Operation[], /*validate*/ true, /*mutate*/ true);
    return result.newDocument as T;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new PatchValidationError(`Failed to apply patch: ${msg}`, patch);
  }
}
