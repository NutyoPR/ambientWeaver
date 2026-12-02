import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_LANES,
  MIN_LANES,
  clampLaneCount,
  highestLoadedSlot,
} from "../src/lib/lanes.ts";

/** A stand-in for the engine's limit, which the view reports at runtime. */
const MAX_LANES = 16;

test("an empty session can shrink to one lane and grow to the engine's sixteen", () => {
  assert.equal(clampLaneCount(1, null, MAX_LANES), MIN_LANES);
  assert.equal(clampLaneCount(0, null, MAX_LANES), MIN_LANES);
  assert.equal(clampLaneCount(-5, null, MAX_LANES), MIN_LANES);
  assert.equal(clampLaneCount(MAX_LANES, null, MAX_LANES), MAX_LANES);
  assert.equal(clampLaneCount(99, null, MAX_LANES), MAX_LANES);
  assert.equal(DEFAULT_LANES, clampLaneCount(DEFAULT_LANES, null, MAX_LANES));
});

test("minus stops at the last lane that holds audio", () => {
  // Audio sits in lane 4 (slot 3): the smallest sensible count is four lanes.
  assert.equal(clampLaneCount(3, 3, MAX_LANES), 4);
  assert.equal(clampLaneCount(2, 3, MAX_LANES), 4);
  assert.equal(clampLaneCount(1, 3, MAX_LANES), 4);
  // Growing is never blocked by loaded audio.
  assert.equal(clampLaneCount(9, 3, MAX_LANES), 9);
});

test("a loaded lane on the very last slot keeps every lane visible", () => {
  assert.equal(clampLaneCount(1, MAX_LANES - 1, MAX_LANES), MAX_LANES);
});

test("nonsense input falls back to the floor instead of breaking the window", () => {
  assert.equal(clampLaneCount(Number.NaN, 3, MAX_LANES), 4);
  assert.equal(clampLaneCount(Number.POSITIVE_INFINITY, 3, MAX_LANES), 4);
  assert.equal(clampLaneCount(Number.NaN, null, MAX_LANES), MIN_LANES);
  assert.equal(clampLaneCount(7.6, null, MAX_LANES), 8);
});

test("highestLoadedSlot finds the last lane with audio", () => {
  assert.equal(highestLoadedSlot(undefined), null);
  assert.equal(highestLoadedSlot([]), null);
  assert.equal(
    highestLoadedSlot([
      { slot: 0, loaded: false },
      { slot: 1, loaded: false },
    ]),
    null,
  );
  assert.equal(
    highestLoadedSlot([
      { slot: 0, loaded: true },
      { slot: 1, loaded: false },
      { slot: 5, loaded: true },
      { slot: 6, loaded: false },
    ]),
    5,
  );
});

test("shrinking is only allowed down to the loaded lanes, so audio is never hidden", () => {
  const tracks = [
    { slot: 2, loaded: true },
    { slot: 3, loaded: false },
  ];
  const floor = highestLoadedSlot(tracks);
  assert.equal(floor, 2);
  assert.equal(clampLaneCount(8, floor, MAX_LANES), 8);
  assert.equal(clampLaneCount(3, floor, MAX_LANES), 3);
  assert.equal(clampLaneCount(2, floor, MAX_LANES), 3, "lane 3 is loaded, so two lanes are too few");
});

test("the ceiling follows the engine's own lane count", () => {
  // If the engine ever reports 24 lanes, the window must be able to show them; if it reports 4,
  // asking for 12 must not render rows the engine does not have.
  assert.equal(clampLaneCount(99, null, 24), 24);
  assert.equal(clampLaneCount(12, null, 4), 4);
  assert.equal(clampLaneCount(3, 10, 4), 11, "the loaded floor still wins over a smaller ceiling");
});
