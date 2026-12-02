// Lane-count maths, kept out of the component so it can be tested with plain `node --test`.

/** Used only until the first `mixer_view` arrives; the engine reports the real limit. */
/** One lane is the minimum worth showing — a session with nothing to mix makes no sense. */
export const MIN_LANES = 1;

/** How many lanes the window opens with. */
export const DEFAULT_LANES = 8;

/**
 * Lane count to show after a +/- request.
 *
 * The floor is the highest lane that holds audio: hiding a loaded lane would leave it playing
 * with no row to see it or reach its controls from. The ceiling is the engine's slot count.
 */
export function clampLaneCount(
  requested: number,
  highestLoaded: number | null,
  maxLanes: number,
): number {
  const floor = highestLoaded === null ? MIN_LANES : Math.max(MIN_LANES, highestLoaded + 1);
  if (!Number.isFinite(requested)) return floor;
  // The floor wins even over a smaller ceiling: hiding loaded audio is the one thing this must
  // never do, even if the view happens to report a lane count that contradicts its own tracks.
  return Math.max(floor, Math.min(maxLanes, Math.round(requested)));
}

/** Highest lane holding audio, or null when every lane is empty. */
export function highestLoadedSlot(
  tracks: readonly { slot: number; loaded: boolean }[] | undefined,
): number | null {
  let highest: number | null = null;
  for (const track of tracks ?? []) {
    if (track.loaded && (highest === null || track.slot > highest)) highest = track.slot;
  }
  return highest;
}
