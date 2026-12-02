// The state file behind the daily cap and leftover-machine cleanup.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createControllerState, parseState, validStateFile, MAX_TRACKED_MACHINES } from "../controller-state.js";

test("state is saved atomically and loaded by the next run", async () => {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), "cll-state-")), "state.json");
  const logs = [];
  const first = createControllerState({ file, log: (line) => logs.push(line) });
  assert.deepEqual([first.persistent, first.loaded, logs], [true, { day: "", ms: 0, machines: [] }, []], "no file yet is a normal first start");
  first.save({ day: "2026-01-05", ms: 10.7, machines: [] });
  first.save({ day: "2026-01-05", ms: 99, machines: [{ name: "sbx-1", backend: "cloud" }] });
  await first.flush();
  assert.equal(existsSync(file + ".tmp"), false);
  assert.deepEqual(createControllerState({ file }).loaded, { day: "2026-01-05", ms: 99, machines: [{ name: "sbx-1", backend: "cloud" }] });
});

test("a damaged or hostile state file loads as bounded, well-formed state", () => {
  const empty = { day: "", ms: 0, machines: [] };
  for (const text of ["{not json", "[]", "null", JSON.stringify({ day: "tomorrow", ms: 5, machines: "x" })]) assert.deepEqual(parseState(text), empty);
  const parsed = parseState(JSON.stringify({ day: "2026-01-05", ms: 1e18, machines: [{ name: "ok-1", backend: "docker" }, { name: "ok-1", backend: "docker" }, { name: "a b; rm", backend: "cloud" }, { name: "x", backend: "other" }, null] }));
  assert.deepEqual(parsed, { day: "2026-01-05", ms: 2000 * 3600000, machines: [{ name: "ok-1", backend: "docker" }] });
  const many = Array.from({ length: MAX_TRACKED_MACHINES + 50 }, (_, i) => ({ name: "sbx-" + i, backend: "cloud" }));
  assert.equal(parseState(JSON.stringify({ machines: many })).machines.length, MAX_TRACKED_MACHINES);
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), "cll-state-")), "state.json");
  writeFileSync(file, "{not json");
  assert.deepEqual(createControllerState({ file }).loaded, empty);
});

test("without a state file nothing is written, and a write failure is logged once", async () => {
  assert.equal(validStateFile("relative/state.json"), "");
  assert.equal(validStateFile("/state/controller.json"), path.normalize("/state/controller.json"));
  const none = createControllerState({ file: "relative/state.json", io: { writeFile: () => assert.fail("no write") } });
  none.save({ day: "", ms: 0, machines: [] });
  await none.flush();
  assert.equal(none.persistent, false);
  const logs = [];
  const broken = createControllerState({ file: path.join(os.tmpdir(), "cll-missing-" + process.pid, "state.json"), log: (line) => logs.push(line) });
  for (const ms of [1, 2]) { broken.save({ day: "2026-01-05", ms, machines: [] }); await broken.flush(); }
  assert.deepEqual(logs, ["controller_state_write_failed"]);
});
