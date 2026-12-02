// Lane maths for native file drops, kept out of the component so it can be tested with plain
// `node --test` (no bundler, no DOM).

export type DropPosition = { x: number; y: number } | undefined;

/**
 * Lane under a native drop position.
 *
 * Tauri reports the drop position in physical pixels, while `lookup` works in CSS pixels, so the
 * caller passes `window.devicePixelRatio` and `document.elementFromPoint`.
 */
export function laneAt(
  position: DropPosition,
  scale: number,
  lookup: (x: number, y: number) => Element | null | undefined,
): number | null {
  if (!position) return null;
  const divisor = scale > 0 ? scale : 1;
  const element = lookup(position.x / divisor, position.y / divisor);
  const attribute = element?.closest("[data-slot]")?.getAttribute("data-slot");
  if (attribute === null || attribute === undefined || attribute === "") return null;
  const slot = Number(attribute);
  return Number.isInteger(slot) ? slot : null;
}

/** First lane after `afterFree` that has no file, or null when the rest are full. */
export function nextFreeLane(
  afterFree: number,
  laneCount: number,
  isLoaded: (slot: number) => boolean,
): number | null {
  for (let slot = afterFree + 1; slot < laneCount; slot += 1) {
    if (!isLoaded(slot)) return slot;
  }
  return null;
}

/** First lane that has no file, or null when they are all full. */
export function firstFreeLane(
  laneCount: number,
  isLoaded: (slot: number) => boolean,
): number | null {
  return nextFreeLane(-1, laneCount, isLoaded);
}

/**
 * Run async jobs one at a time, in the order they are queued.
 *
 * Two drops at once would both pick the same "next free" lane from a stale snapshot. A failing
 * job is reported through `onError` and the queue keeps working — one rejected promise must not
 * disable every later job.
 */
export function serialQueue(onError: (message: string) => void): (job: () => Promise<void>) => void {
  let chain: Promise<void> = Promise.resolve();
  return (job) => {
    chain = chain.then(job).catch((err: unknown) => onError(String(err)));
  };
}
