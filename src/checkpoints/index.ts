import { randomUUID } from "node:crypto";
import {
  writeFileSync,
  existsSync,
  readFileSync,
  unlinkSync,
  appendFileSync,
} from "node:fs";
import { ensure, privateFile, save, json } from "../domain/fs.js";
import { runId, type State } from "../domain/types.js";

export function path(id: string, file = "state.json") {
  return privateFile("runs/" + runId.parse(id) + "/" + file);
}
export function read(id: string) {
  const s = json<State>(path(id));
  ensure(s.id === id, "Invalid state");
  return s;
}
export function persist(s: State) {
  save(path(s.id), s);
  appendFileSync(
    path(s.id, "journal.jsonl"),
    JSON.stringify({
      at: new Date().toISOString(),
      stage: s.stage,
      status: s.status,
      revision: s.revision,
      attempts: s.attempts,
      tokens: s.tokens,
    }) + "\n",
    { mode: 0o600 },
  );
}
export function create(manifest: string, approval: string) {
  const state: State = {
    id: randomUUID(),
    manifest,
    approval,
    status: "paused",
    stage: "created",
    attempts: 0,
    tokens: 0,
    elapsedMs: 0,
    revision: 0,
    checks: [],
  };
  persist(state);
  return state.id;
}
export function lock(id: string) {
  ensure(existsSync(path(id)), "Unknown run");
  return acquire(path(id, "owner"));
}
export function acquire(file: string) {
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, "utf8"));
    ensure(Number.isSafeInteger(pid) && pid > 0, "Invalid run owner");
    try {
      process.kill(pid, 0);
      throw Error("Run already active");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
    }
    unlinkSync(file);
  }
  writeFileSync(file, String(process.pid), { flag: "wx", mode: 0o600 });
  return () => unlinkSync(file);
}
export function rollback(id: string) {
  const unlock = lock(id);
  try {
    const s = read(id);
    ensure(s.stage !== "finalized", "Published repositories are immutable");
    if (s.revision > 0) {
      s.revision--;
      s.stage = s.revision ? "generated" : s.modules ? "planned" : "specified";
      if (!s.revision && s.modules) s.modules.completed--;
    } else if (s.stage === "planned" && s.modules) {
      if (s.modules.completed > 0) s.modules.completed--;
      else {
        delete s.modules;
        s.stage = "specified";
      }
    } else if (s.stage === "specified") s.stage = "analyzed";
    else if (s.stage === "analyzed") s.stage = "created";
    else throw Error("No previous checkpoint");
    s.status = "paused";
    delete s.error;
    s.checks = [];
    persist(s);
    return s;
  } finally {
    unlock();
  }
}
