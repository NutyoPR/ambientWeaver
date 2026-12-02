// Fade-handle maths for the waveform, kept out of the component so `node --test` can cover it.

import type { FadeCurve } from "$lib/types";

/** Which end of the clip a handle belongs to. */
export type FadeSide = "in" | "out";

/** Gain of a fade curve at position `t` (0…1), matching `FadeCurve::shape` in the engine. */
export function fadeGain(curve: FadeCurve, t: number, amount = 0.5): number {
  const clamped = Math.min(1, Math.max(0, t));
  switch (curve) {
    case "Exponential":
      return clamped * clamped;
    case "EqualPower":
      return Math.sin((clamped * Math.PI) / 2);
    case "Decibel":
      // −60 dB to unity: what a fade sounds like. Mirrors `FadeCurve::shape` in the engine.
      return clamped <= 0 ? 0 : 10 ** ((clamped - 1) * 3);
    case "Custom":
      // 4^(2a − 1): a = 0 → t^0.25, a = 0.5 → t, a = 1 → t^4.
      return clamped === 0 ? 0 : clamped ** 4 ** (2 * Math.min(1, Math.max(0, amount)) - 1);
    default:
      return clamped;
  }
}

/** Where a fade of `ms` ends, as a fraction of the clip (0…1). */
export function msToFraction(ms: number, durationMs: number): number {
  if (!(durationMs > 0)) return 0;
  return Math.min(1, Math.max(0, ms / durationMs));
}

/**
 * Longest a fade may be on one side: the clip, minus whatever the opposite fade already takes.
 * Fades cannot overlap, so the two ramps always describe a real audible region in between.
 */
export function maxFadeMs(durationMs: number, otherMs: number): number {
  if (!(durationMs > 0)) return 0;
  return Math.max(0, durationMs - Math.max(0, otherMs));
}

/**
 * Fade length in ms for a handle dragged to `fraction` of the clip.
 *
 * The fade-out handle counts backwards from the end, so it is the mirror of the fade-in one.
 */
export function fadeFromPointer(
  fraction: number,
  side: FadeSide,
  durationMs: number,
  otherMs: number,
): number {
  if (!(durationMs > 0) || !Number.isFinite(fraction)) return 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  const ms = side === "in" ? clamped * durationMs : (1 - clamped) * durationMs;
  return Math.min(ms, maxFadeMs(durationMs, otherMs));
}

/** A drag in progress: which handle, and the two fade lengths it is working with. */
export type DragState = { side: FadeSide; fadeInMs: number; fadeOutMs: number };

/**
 * Start a drag from the lane's own fades.
 *
 * Callers must pass the values read *before* the drag echo takes over: seeding from the echo is
 * how dragging one handle silently zeroed the other.
 */
export function startDrag(side: FadeSide, fadeInMs: number, fadeOutMs: number): DragState {
  return { side, fadeInMs, fadeOutMs };
}

/** The drag after the pointer reached `fraction`. The opposite fade is never touched. */
export function dragTo(state: DragState, fraction: number, durationMs: number): DragState {
  return state.side === "in"
    ? { ...state, fadeInMs: fadeFromPointer(fraction, "in", durationMs, state.fadeOutMs) }
    : { ...state, fadeOutMs: fadeFromPointer(fraction, "out", durationMs, state.fadeInMs) };
}

/** Handle position as a fraction of the clip: fade-in from the left, fade-out from the right. */
export function handleFraction(ms: number, side: FadeSide, durationMs: number): number {
  const fraction = msToFraction(ms, durationMs);
  return side === "in" ? fraction : 1 - fraction;
}

/** Something to pick: where it sits across the clip, and the row it is drawn on. */
export type Pickable = { id: string; x: number; row?: number };

/**
 * Which of several markers the pointer is closest to, within `slack` pixels.
 *
 * Horizontal distance alone cannot tell two nodes apart when they land at the same instant — a
 * muffle and a handover joined with AND sit at exactly the same x — so the first entry in the list
 * always won and the other node could never be grabbed. Each node is drawn on its own row, so a
 * candidate on another row is only considered when nothing on the pointer's row is near enough.
 */
export function nearestWithin(
  x: number,
  markers: readonly Pickable[],
  slack = 14,
  row?: number,
  rowSlack = 10,
): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const marker of markers) {
    const distance = Math.abs(x - marker.x);
    const offRow = row !== undefined && marker.row !== undefined && Math.abs(row - marker.row) > rowSlack;
    // Off-row candidates are pushed past `slack`, so they only win by being the sole option…
    const rank = offRow ? distance + slack + 1 : distance;
    if (rank < bestDistance) {
      bestDistance = rank;
      best = marker.id;
    }
  }
  // …and a press that is near nothing, on any row, is a seek rather than a stray node drag.
  return bestDistance <= slack ? best : null;
}

/** Marker position in ms for a pointer at `fraction` of the clip. */
export function markerMs(fraction: number, durationMs: number): number {
  if (!(durationMs > 0) || !Number.isFinite(fraction)) return 0;
  return Math.min(Math.max(0, fraction), 1) * durationMs;
}

/** The nearer handle to a pointer, or null when neither is within `slack` pixels. */
export function pickHandle(
  x: number,
  width: number,
  fadeInMs: number,
  fadeOutMs: number,
  durationMs: number,
  slack = 14,
): FadeSide | null {
  if (!(width > 0)) return null;
  const fadeInX = handleFraction(fadeInMs, "in", durationMs) * width;
  const fadeOutX = handleFraction(fadeOutMs, "out", durationMs) * width;
  const toIn = Math.abs(x - fadeInX);
  const toOut = Math.abs(x - fadeOutX);
  // When the two fades exactly meet both handles sit on the same pixel; break the tie by which
  // half of the clip the pointer is in, so neither handle becomes unreachable.
  const nearest: FadeSide =
    toIn === toOut ? (x <= width / 2 ? "in" : "out") : toIn < toOut ? "in" : "out";
  return Math.min(toIn, toOut) <= slack ? nearest : null;
}
