import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MARKER_KINDS,
  addNode,
  anchorOnTop,
  clipFraction,
  clipMsAt,
  kindLabel,
  landingTimes,
  moveNode,
  newMarker,
  normalizeChain,
  ownsTime,
  patchNode,
  removeNode,
} from "../src/lib/markers.ts";
import type { MarkerSpec, TrackView } from "../src/lib/types.ts";

/** A chain of the given kinds, top first, as the ladder would build it. */
function chain(...kinds: MarkerSpec["kind"][]): MarkerSpec[] {
  return kinds.map((kind, index) => newMarker(kind, index === 0 ? "At" : "Then", index * 1_000));
}

/** A view with nothing loaded, so only the fields a test sets matter. */
function view(markers: MarkerSpec[], extra: Partial<TrackView> = {}): TrackView {
  return {
    slot: 0,
    handover_at_ms: 0,
    handover_len_ms: 0,
    handover_slot: null,
    duck_out_ms: 0,
    duck_in_ms: 0,
    duck_len_ms: 0,
    muffle_at_ms: 0,
    muffle_len_ms: 0,
    muffle_amount: 0,
    pause_at_ms: 0,
    start_at_ms: 0,
    pause_fade_ms: 0,
    start_fade_ms: 0,
    entry_wait_ms: 0,
    thin_at_ms: 0,
    thin_len_ms: 0,
    thin_amount: 0,
    volume_at_ms: 0,
    volume_fade_ms: 0,
    volume_db: 0,
    wait_spans: [],
    markers,
    load_id: 0,
    label: null,
    file: null,
    gain_db: 0,
    ramp_ms: 250,
    curve: "Decibel",
    curve_amount: 0.5,
    fade_in_ms: 2_000,
    fade_out_ms: 3_000,
    loop_enabled: false,
    silenced: false,
    playing: false,
    loaded: true,
    duration_s: 60,
    position_s: 0,
    meter: 0,
    ...extra,
  };
}

test("the top node always anchors a time and everything below follows a rung", () => {
  const markers = chain("Muffle", "Duck");
  markers[0].relation = "Then"; // as a preset could have it
  markers[1].relation = "At";
  const fixed = normalizeChain(markers);
  assert.equal(fixed[0].relation, "At");
  assert.equal(fixed[1].relation, "Then", "a stray absolute below the top becomes THEN");
});

test("a lane takes one node per kind, but any number of waits", () => {
  const once = addNode(chain(), "Duck");
  assert.ok("markers" in once);
  const again = addNode(once.markers, "Duck");
  assert.ok("error" in again, "a second duck is refused");
  assert.match(again.error, /already has a duck/);

  const first = addNode(chain(), "Wait");
  assert.ok("markers" in first);
  const second = addNode(first.markers, "Wait");
  assert.ok("markers" in second, "waits may repeat");
  assert.equal(second.markers.filter((m) => m.kind === "Wait").length, 2);
});

test("a node added to a non-empty ladder follows the one above it", () => {
  const added = addNode(chain("Muffle"), "Thin");
  assert.ok("markers" in added);
  assert.equal(added.markers[1].relation, "Then");
  const first = addNode([], "Volume");
  assert.ok("markers" in first);
  assert.equal(first.markers[0].relation, "At");
});

test("moving a node re-times the ladder and repairs the top", () => {
  const markers = chain("Muffle", "Duck", "Thin");
  const moved = moveNode(markers, 0, 2); // muffle to the bottom
  assert.deepEqual(
    moved.map((m) => m.kind),
    ["Duck", "Thin", "Muffle"],
  );
  assert.equal(moved[0].relation, "At", "the new top owns a time");
  assert.equal(moved[1].relation, "Then");
  // Out-of-range moves change nothing.
  assert.equal(moveNode(markers, 0, 5), markers);
  assert.equal(moveNode(markers, -1, 0), markers);
});

test("only the top node can be re-timed by a drag", () => {
  const markers = chain("Muffle", "Duck");
  assert.equal(ownsTime(markers, "Muffle"), true);
  assert.equal(ownsTime(markers, "Duck"), false);
  const moved = anchorOnTop(markers, "Muffle", 12_000);
  assert.equal(moved[0].at_ms, 12_000);
  assert.equal(anchorOnTop(markers, "Duck", 3_000), markers, "a lower node is left alone");
});

test("dropping a kind the lane does not have makes it the top node", () => {
  const dropped = anchorOnTop(chain("Duck"), "Muffle", 7_500);
  assert.equal(dropped[0].kind, "Muffle");
  assert.equal(dropped[0].at_ms, 7_500);
  assert.equal(dropped[1].kind, "Duck");
});

test("patching a node keeps the ladder valid", () => {
  const markers = chain("Muffle", "Duck");
  const patched = patchNode(markers, 1, { len_ms: 9_000 });
  assert.equal(patched[1].len_ms, 9_000);
  assert.equal(patched[1].relation, "Then");
  assert.equal(patched[0].relation, "At");
});

test("removing a node leaves the ladder valid", () => {
  const markers = chain("Muffle", "Duck", "Thin");
  const left = removeNode(markers, 0);
  assert.deepEqual(
    left.map((m) => m.kind),
    ["Duck", "Thin"],
  );
  assert.equal(left[0].relation, "At");
});

test("the read-out uses the top node's time and the wait's resolved span", () => {
  const markers = chain("Wait", "Muffle", "Wait", "Duck");
  // The top node owns the time, and the engine resolved its span from exactly that.
  markers[0].at_ms = 10_000;
  const times = landingTimes(
    view(markers, {
      // The engine resolved a 10–25 s gap for the first wait and a 40–45 s gap for the second.
      wait_spans: [
        [10_000, 25_000],
        [40_000, 45_000],
      ],
      muffle_at_ms: 25_000,
      duck_out_ms: 45_000,
    }),
  );
  // One entry per row, so two waits cannot overwrite each other.
  assert.deepEqual(times, [10_000, 25_000, 40_000, 45_000]);
});

test("a wait below the top shows its own span, not zero", () => {
  const markers = chain("Muffle", "Wait");
  const times = landingTimes(
    view(markers, { muffle_at_ms: 3_000, wait_spans: [[3_000, 8_000]] }),
  );
  assert.equal(times[1], 3_000, "the wait shows the span the engine resolved");
});

test("every kind the menu offers has a label and a fresh node", () => {
  for (const kind of MARKER_KINDS) {
    assert.ok(kindLabel(kind).length > 0, `${kind} needs a label`);
    const marker = newMarker(kind, "At");
    assert.equal(marker.kind, kind);
    assert.ok(marker.len_ms > 0, `${kind} needs a duration that does something`);
  }
  assert.equal(kindLabel("Pause"), "pause at");
  assert.equal(kindLabel("Start"), "start at");
});

/** A canvas at (10, 5), 200 × 80 CSS pixels, as `getBoundingClientRect` reports it. */
const canvas = {
  getBoundingClientRect: () => ({
    left: 10,
    top: 5,
    right: 210,
    bottom: 85,
    width: 200,
    height: 80,
  }),
};

test("a pointer maps to the same place in the clip from either drag path", () => {
  // The ladder's row drop and the waveform's line drag both go through this pair.
  assert.equal(clipFraction(canvas, 110), 0.5);
  assert.equal(clipMsAt(canvas, 110, 40, 60_000), 30_000);
  assert.equal(clipMsAt(canvas, 10, 40, 60_000), 0, "the left edge is the clip's start");
  assert.equal(clipMsAt(canvas, 210, 40, 60_000), 60_000);
  assert.equal(clipMsAt(canvas, 400, 40, 60_000), null, "horizontally off the lane is not a drop");
  assert.equal(clipFraction(canvas, 400), 1, "a fraction always clamps, a drop does not");
});

test("a drop just above or below the waveform still lands on the clip", () => {
  assert.equal(clipMsAt(canvas, 110, 0, 60_000), 30_000, "18 px of slack above");
  assert.equal(clipMsAt(canvas, 110, 100, 60_000), 30_000, "and below");
  assert.equal(clipMsAt(canvas, 110, 200, 60_000), null, "far away is not a drop");
  assert.equal(clipMsAt(canvas, 0, 40, 60_000), null, "and neither is a miss to the left");
});

test("an unmeasured canvas or an empty clip has no position", () => {
  assert.equal(clipFraction(null, 110), null);
  assert.equal(clipFraction(canvas, 110) === null, false);
  assert.equal(clipMsAt(canvas, 110, 40, 0), null, "no clip, no millisecond");
  assert.equal(clipMsAt(null, 110, 40, 60_000), null);
  assert.equal(
    clipFraction({ getBoundingClientRect: () => ({ ...canvas.getBoundingClientRect(), width: 0 }) }, 10),
    null,
    "a collapsed canvas measures nothing",
  );
});
