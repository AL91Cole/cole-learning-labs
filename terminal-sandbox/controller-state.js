// Controller state that must outlive a restart: machine time used today (for the
// daily spending cap) and the names of the learner machines this controller
// created and has not yet confirmed deleted (so a restart can remove leftovers).
// The file holds no learner content, credentials or machine addresses.
import path from "node:path";
import { readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";

export const MACHINE_BACKENDS = Object.freeze(["cloud", "docker"]);
/** Provider sandbox ids and this controller's own container names. */
export const MACHINE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** Failed starts can leave names behind; the oldest are dropped past this. */
export const MAX_TRACKED_MACHINES = 200;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAY_MS = 2000 * 3600000;

/** An absolute path, or "" (state is then kept in memory only). */
export function validStateFile(value) {
  return typeof value === "string" && value.length <= 1024 && !value.includes("\0") && path.isAbsolute(value) ? path.normalize(value) : "";
}

/** Reads untrusted file text into a bounded, well-formed state. Never throws. */
export function parseState(text) {
  const empty = { day: "", ms: 0, machines: [] };
  let data;
  try {
    data = JSON.parse(String(text));
  } catch {
    return empty;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return empty;
  const day = typeof data.day === "string" && DAY.test(data.day) ? data.day : "";
  const ms = day && Number.isFinite(data.ms) && data.ms > 0 ? Math.min(Math.floor(data.ms), MAX_DAY_MS) : 0;
  const seen = new Set(), machines = [];
  for (const item of Array.isArray(data.machines) ? data.machines.slice(-MAX_TRACKED_MACHINES) : []) {
    if (!item || typeof item.name !== "string" || !MACHINE_NAME.test(item.name) || !MACHINE_BACKENDS.includes(item.backend) || seen.has(item.name)) continue;
    seen.add(item.name);
    machines.push({ name: item.name, backend: item.backend });
  }
  return { day, ms, machines };
}

/**
 * `loaded` is what the last run left behind. `save(state)` replaces the file
 * (written beside it, then renamed, so a crash never leaves half a file); calls
 * made while a write is running collapse into one write of the latest state.
 */
export function createControllerState({ file = "", log = () => {}, io = {} } = {}) {
  const target = validStateFile(file);
  const read = io.readFileSync || readFileSync, write = io.writeFile || writeFile, move = io.rename || rename;
  let loaded = { day: "", ms: 0, machines: [] };
  if (target) {
    try {
      loaded = parseState(read(target, "utf8"));
    } catch (error) {
      // No file yet is the normal first start.
      if (error?.code !== "ENOENT") log("controller_state_read_failed");
    }
  }
  let next = null, writing = null, failed = false;
  async function drain() {
    while (next) {
      const text = next;
      next = null;
      try {
        await write(target + ".tmp", text, { mode: 0o600 });
        await move(target + ".tmp", target);
        failed = false;
      } catch {
        // Say so once per outage. The cap and cleanup still work until a restart.
        if (!failed) log("controller_state_write_failed");
        failed = true;
      }
    }
    writing = null;
  }
  return {
    persistent: Boolean(target),
    loaded,
    save(state) {
      if (!target) return;
      next = JSON.stringify({ version: 1, day: state.day, ms: Math.max(0, Math.floor(state.ms)), machines: state.machines.slice(-MAX_TRACKED_MACHINES) });
      writing ||= drain();
    },
    flush: async () => {
      while (writing) await writing;
    },
  };
}
