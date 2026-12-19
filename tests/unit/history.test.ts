import "../isolated.js";
import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { hash, local, save, atomic } from "../../src/domain/fs.js";
import { job } from "../../src/wishes/approval.js";
import { history } from "../../src/wishes/index.js";
import { removeWishes, conversations } from "../../src/studio/history.js";

function fixture(status = "completed") {
  const id = randomUUID(),
    dir = "output/wish-" + id;
  save(job(id), {
    id,
    created: new Date().toISOString(),
    text: "Demo",
    mode: "graphic",
    status,
    stage: "Test",
    steps: [],
    checks: [],
    attempts: 0,
    tokens: 0,
    elapsedMs: 0,
    artifacts: [{ name: "test.svg", bytes: 2, sha256: hash("ok") }],
  });
  return {
    id,
    output: local(dir + "/test.svg"),
    input: local(".genie-requests/" + id + "/file.txt"),
  };
}
it("removes history and inputs while preserving exports by default", () => {
  const w = fixture();
  atomic(w.output, "ok");
  atomic(w.input, "input");
  expect(() => removeWishes({ id: w.id })).toThrow();
  expect(() => removeWishes({ id: "../models", confirmed: true })).toThrow();
  removeWishes({ id: w.id, confirmed: true });
  expect(existsSync(w.input)).toBe(false);
  expect(existsSync(w.output)).toBe(true);
  expect(existsSync(job(w.id))).toBe(false);
});
it("refuses active wishes and modified files and clears beyond the display limit", () => {
  const active = fixture("running");
  expect(() => removeWishes({ id: active.id, confirmed: true })).toThrow();
  const w = fixture();
  atomic(w.output, "user edits");
  const opts = { id: w.id, confirmed: true, exports: true };
  expect(() => removeWishes(opts)).toThrow();
  expect(existsSync(w.output)).toBe(true);
  atomic(w.output, "ok");
  removeWishes(opts);
  expect(existsSync(w.output)).toBe(false);
  const state = history().find((x) => x.id === active.id)!;
  save(job(active.id), { ...state, status: "cancelled" });
  for (let i = 0; i < 100; i++) fixture();
  expect(history()).toHaveLength(100);
  expect(removeWishes({ id: "all", confirmed: true }).deleted).toBe(101);
  expect(history()).toEqual([]);
}, 30000);
it("keeps conversation data scoped to the workspace and redacts a deleted auto-title", () => {
  const store = conversations(false);
  const t = store.modify({
    action: "append",
    question: "private",
    answer: "answer",
  })[0]!;
  store.modify({ action: "delete", id: t.id, message: t.messages[0]!.id });
  expect(JSON.stringify(store.read())).not.toContain("private");
  expect(conversations(true).read()).toEqual([]);
  expect(store.modify({ action: "clear", confirmed: true })).toEqual([]);
});
