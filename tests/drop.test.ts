import assert from "node:assert/strict";
import { test } from "node:test";

import { firstFreeLane, laneAt, nextFreeLane, serialQueue } from "../src/lib/drop.ts";

/** Stand-in for the three DOM calls `laneAt` makes. */
function laneElement(slot: number): Element {
  return { closest: () => ({ getAttribute: () => String(slot) }) } as unknown as Element;
}

test("a drop maps to the lane under the cursor", () => {
  const asked: Array<[number, number]> = [];
  const slot = laneAt({ x: 120, y: 40 }, 1, (x, y) => {
    asked.push([x, y]);
    return laneElement(3);
  });
  assert.equal(slot, 3);
  assert.deepEqual(asked, [[120, 40]]);
});

test("physical pixels are divided by the display scale", () => {
  const asked: Array<[number, number]> = [];
  laneAt({ x: 240, y: 80 }, 2, (x, y) => {
    asked.push([x, y]);
    return laneElement(1);
  });
  assert.deepEqual(asked, [[120, 40]]);
  // A missing or nonsense scale must not turn into Infinity/NaN coordinates.
  laneAt({ x: 10, y: 10 }, 0, (x, y) => {
    asked.push([x, y]);
    return laneElement(1);
  });
  assert.deepEqual(asked.at(-1), [10, 10]);
});

test("lane zero is not confused with no lane", () => {
  assert.equal(laneAt({ x: 1, y: 1 }, 1, () => laneElement(0)), 0);
});

test("a drop that misses a lane yields null", () => {
  assert.equal(laneAt(undefined, 1, () => laneElement(2)), null);
  assert.equal(laneAt({ x: 5, y: 5 }, 1, () => null), null);
  const notALane = { closest: () => null } as unknown as Element;
  assert.equal(laneAt({ x: 5, y: 5 }, 1, () => notALane), null);
  const emptyAttribute = { closest: () => ({ getAttribute: () => "" }) } as unknown as Element;
  assert.equal(laneAt({ x: 5, y: 5 }, 1, () => emptyAttribute), null);
});

test("extra dropped files fill the following free lanes", () => {
  const loaded = new Set([1, 2, 4]);
  const isLoaded = (slot: number) => loaded.has(slot);
  assert.equal(nextFreeLane(0, 8, isLoaded), 3);
  assert.equal(nextFreeLane(3, 8, isLoaded), 5);
  assert.equal(nextFreeLane(7, 8, isLoaded), null);
  assert.equal(firstFreeLane(8, isLoaded), 0);
  assert.equal(firstFreeLane(2, () => true), null);
  assert.equal(firstFreeLane(0, () => false), null);
});

test("queued jobs run one at a time, in order", async () => {
  const order: string[] = [];
  const enqueue = serialQueue(() => {});
  const done = new Promise<void>((resolve) => {
    enqueue(async () => {
      await new Promise((wait) => setTimeout(wait, 10));
      order.push("first");
    });
    enqueue(async () => {
      order.push("second");
      resolve();
    });
  });
  assert.deepEqual(order, [], "nothing runs before the queue is awaited");
  await done;
  assert.deepEqual(order, ["first", "second"]);
});

test("a failing job is reported and later jobs still run", async () => {
  const failures: string[] = [];
  const order: string[] = [];
  const enqueue = serialQueue((message) => failures.push(message));

  enqueue(async () => {
    order.push("first");
    throw new Error("boom");
  });
  await new Promise<void>((resolve) => {
    enqueue(async () => {
      order.push("second");
      resolve();
    });
  });

  assert.deepEqual(order, ["first", "second"], "the queue must survive a rejection");
  assert.equal(failures.length, 1);
  assert.match(failures[0], /boom/);
});
