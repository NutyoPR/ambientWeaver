/** Shortest crossfade the engine will run; anything shorter is a hard cut. */
export const MIN_CROSSFADE_MS = 100;

/**
 * Crossfade length in milliseconds from the free-form input.
 *
 * An empty or junk field must never reach the engine as 0 or NaN: a zero-length crossfade is a
 * hard cut, which is the one thing the mixer promises never to do. `limitMs` is the engine's
 * `MAX_TRANSITION_MS`, which the box's own `max` cannot enforce for typed values.
 */
export function crossfadeMs(seconds: number | null | undefined, limitMs: number): number {
  const value = Number(seconds);
  if (!Number.isFinite(value)) return MIN_CROSSFADE_MS;
  return Math.min(limitMs, Math.max(MIN_CROSSFADE_MS, Math.round(value * 1000)));
}
