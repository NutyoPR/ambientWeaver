import assert from "node:assert/strict";
import { test } from "node:test";

import { MIN_CROSSFADE_MS, crossfadeMs } from "../src/lib/crossfade.ts";

const LIMIT_MS = 60_000;

test("a cleared or junk field never becomes a hard cut", () => {
  assert.equal(crossfadeMs(null, LIMIT_MS), MIN_CROSSFADE_MS);
  assert.equal(crossfadeMs(undefined, LIMIT_MS), MIN_CROSSFADE_MS);
  assert.equal(crossfadeMs(Number.NaN, LIMIT_MS), MIN_CROSSFADE_MS);
  assert.equal(crossfadeMs(-3, LIMIT_MS), MIN_CROSSFADE_MS);
  assert.equal(crossfadeMs(0, LIMIT_MS), MIN_CROSSFADE_MS);
});

test("a real duration is converted, and capped where the engine caps it", () => {
  assert.equal(crossfadeMs(5, LIMIT_MS), 5_000);
  assert.equal(crossfadeMs(0.1, LIMIT_MS), 100);
  assert.equal(crossfadeMs(0.05, LIMIT_MS), MIN_CROSSFADE_MS);
  assert.equal(crossfadeMs(500, LIMIT_MS), LIMIT_MS);
});
