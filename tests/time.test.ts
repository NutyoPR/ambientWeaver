import assert from "node:assert/strict";
import { test } from "node:test";

import { formatTime, parseSeek, parseTime } from "../src/lib/time.ts";

test("the playhead reads back as min:ss, and as h:mm:ss past an hour", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(9), "0:09");
  assert.equal(formatTime(90), "1:30");
  assert.equal(formatTime(3_599), "59:59");
  assert.equal(formatTime(3_600), "1:00:00");
  assert.equal(formatTime(3_723), "1:02:03");
  // Rubbish in, a usable field out.
  assert.equal(formatTime(-5), "0:00");
  assert.equal(formatTime(Number.NaN), "0:00");
});

test("typed time is understood in the shapes people actually type", () => {
  assert.equal(parseTime("90"), 90);
  assert.equal(parseTime("1:30"), 90);
  assert.equal(parseTime("01:30"), 90);
  assert.equal(parseTime("1:02:03"), 3_723);
  assert.equal(parseTime(" 2:05 "), 125);
  assert.equal(parseTime("0:00"), 0);
  assert.equal(parseTime("90.5"), 90.5);
});

test("nonsense is refused instead of seeking somewhere wrong", () => {
  assert.equal(parseTime(""), null);
  assert.equal(parseTime("abc"), null);
  assert.equal(parseTime("1:2:3:4"), null);
  assert.equal(parseTime("-5"), null);
  assert.equal(parseTime("1:-2"), null);
  assert.equal(parseTime("1.5:30"), null, "a fraction of a minute is ambiguous");
});

test("a seek is clamped to the clip", () => {
  assert.equal(parseSeek("99:00", 90), 90);
  assert.equal(parseSeek("1:30", 600), 90);
  assert.equal(parseSeek("0:00", 600), 0);
  assert.equal(parseSeek("junk", 600), null);
});
