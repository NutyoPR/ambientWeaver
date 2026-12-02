import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// The window calls Rust commands by name through `invoke`, and a name that is not registered in
// `generate_handler!` only fails at runtime — in front of the user. This keeps the two lists honest.

const api = readFileSync(new URL("../src/lib/api.ts", import.meta.url), "utf8");
const rust = readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8");

test("every command the window invokes is registered in the Tauri handler", () => {
  const invoked = [...api.matchAll(/\binvoke(?:<[^>]*>)?\(\s*"([a-z_]+)"/g)].map((match) => match[1]);
  assert.ok(invoked.length > 10, `expected the api surface to be bigger, found ${invoked.length}`);

  const handler = rust.match(/generate_handler!\[([\s\S]*?)\]/);
  assert.ok(handler, "generate_handler! not found in src-tauri/src/lib.rs");
  const registered = new Set(
    handler[1]
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name !== ""),
  );

  const missing = invoked.filter((name) => !registered.has(name));
  assert.deepEqual(missing, [], `called from the window but not registered: ${missing.join(", ")}`);
});

test("every command declared with #[tauri::command] is registered", () => {
  const declared = [...rust.matchAll(/#\[tauri::command[^\]]*\]\s*(?:pub\s+)?fn\s+([a-z_]+)/g)].map(
    (match) => match[1],
  );
  const handler = rust.match(/generate_handler!\[([\s\S]*?)\]/);
  assert.ok(handler);
  const registered = new Set(handler[1].split(",").map((name) => name.trim()).filter(Boolean));

  const forgotten = declared.filter((name) => !registered.has(name));
  assert.deepEqual(forgotten, [], `declared but never registered: ${forgotten.join(", ")}`);
});
