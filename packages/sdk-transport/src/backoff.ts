import type { BackoffOptions } from './types.js';

export const DEFAULT_BACKOFF: BackoffOptions = { min: 500, max: 15000, factor: 2, jitter: 0.2 };

/**
 * Exponential backoff with symmetric jitter.
 *   delay(n) = clamp(min * factor^n) * (1 + rand(-jitter, +jitter))
 *
 * Attempt counter starts at 0. Provide a random source for deterministic tests.
 */
export function computeBackoff(
  attempt: number,
  opts: BackoffOptions = DEFAULT_BACKOFF,
  rand: () => number = Math.random,
): number {
  if (attempt < 0 || !Number.isFinite(attempt)) attempt = 0;
  const raw = opts.min * Math.pow(opts.factor, attempt);
  const capped = Math.min(raw, opts.max);
  const jitter = (rand() * 2 - 1) * opts.jitter; // -j..+j
  const withJitter = capped * (1 + jitter);
  return Math.max(0, Math.round(withJitter));
}

/** Iterable that yields successive backoff delays; useful for tests / manual retries. */
export function* backoffIterator(
  opts: BackoffOptions = DEFAULT_BACKOFF,
  rand: () => number = Math.random,
): Generator<number, never, void> {
  let n = 0;
  while (true) {
    yield computeBackoff(n, opts, rand);
    n += 1;
  }
}
