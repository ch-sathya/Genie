import { expect, it } from "vitest";
import { z } from "zod";
import { authorize, settings } from "../../src/authorization/index.js";
import { begin, execute } from "../../src/orchestration/index.js";
import {
  validatePlan,
  taskFor,
  acceptModule,
  type Plan,
} from "../../src/generation/plan.js";
import { local, json } from "../../src/domain/fs.js";
import type { Files, Model } from "../../src/domain/types.js";
import type { Spec } from "../../src/cleanroom/index.js";
import { read, rollback } from "../../src/checkpoints/index.js";
import { dispatch } from "../../src/commands/index.js";
const { source, spec } = json<{ source: Files; spec: Spec }>(
  local("tests/fixtures/stack.json"),
);
const checks = spec.behaviors[0]!.checks;
const design: Spec = {
  architecture: spec.architecture,
  behaviors: [
    {
      behavior: "Greet through the API",
      support: [0],
      checks: checks.slice(0, 2),
    },
    { behavior: "Show greeting", support: [0], checks: checks.slice(2) },
  ],
};
const api = "backend/app/main.py",
  app = "web/src/App.tsx";
const plan: Plan = {
  modules: [
    {
      name: "API",
      contract: "Provide GET /greet",
      files: [api],
      dependencies: [],
      behaviors: [0],
    },
    {
      name: "Page",
      contract: "Render response",
      files: [app],
      dependencies: [0],
      behaviors: [1],
    },
  ],
};
function model(answers: unknown[], requests: unknown[] = []): Model {
  return {
    async ask<T>(_s: string, data: unknown, schema: z.ZodType<T>) {
      requests.push(data);
      return schema.parse(answers.shift());
    },
  };
}
const patch = (path: string, content = source[path]!) => ({
  files: [{ path, content }],
});
function fixture() {
  const manifest = "examples/manifest.json";
  authorize(manifest);
  return begin(manifest);
}
const first = [{ ...design, blockers: [], excludedNames: [] }, plan];
it("rejects cycles, duplicate files, forbidden paths and gaps in coverage", () => {
  const c = settings();
  for (const change of [
    { dependencies: [1] },
    { files: [app, api] },
    { behaviors: [0] },
    { files: ["web/src/../App.tsx"] },
    { files: ["web/src/main.tsx", app] },
  ]) {
    const p = structuredClone(plan);
    Object.assign(p.modules[1]!, change);
    expect(() => validatePlan(p, c, design)).toThrow();
  }
});
it("resumes after module interruption and repairs only the failing module", async () => {
  const id = fixture();
  await expect(
    execute(id, "generated", undefined, {
      model: model([...first, patch(api)]),
    }),
  ).rejects.toThrow();
  expect(read(id).modules?.completed).toBe(1);
  const calls: unknown[] = [];
  let n = 0;
  const state = await execute(id, "verified", undefined, {
    model: model([patch(app, "broken"), patch(app)], calls),
    verify: async (_, files) => {
      expect(files[api]).toBe(source[api]);
      return [
        { name: "build", passed: ++n === 2, detail: "src/App.tsx error" },
      ];
    },
  });
  expect(state.attempts).toBe(1);
  expect(calls).toHaveLength(2);
  expect(JSON.stringify(calls)).not.toContain("from fastapi import");
  expect(rollback(id).revision).toBe(1);
  expect(taskFor(id, 1).current[app]).toBe("broken");
}, 20000);
it("allows a local agent to hand off a task without bypassing approval or release checks", async () => {
  const id = fixture();
  const ctrl = new AbortController();
  await execute(id, "planned", ctrl.signal, { model: model([...first]) });
  const task = taskFor(id);
  expect(task.base).toHaveLength(64);
  expect(() =>
    acceptModule(
      task,
      { module: 0, base: task.base, ...patch(app) },
      settings(),
      () => {},
    ),
  ).toThrow(/outside assigned/);
  const request = { run: id, base: task.base, module: 0, ...patch(api) };
  await dispatch("submit", request, ctrl.signal);
  await expect(dispatch("submit", request, ctrl.signal)).rejects.toThrow();
  expect(taskFor(id).module).toBe(1);
  await execute(id, "generated", ctrl.signal, { model: model([patch(app)]) });
  await expect(
    execute(id, "verified", ctrl.signal, {
      reviewOnly: true,
      model: model([]),
      verify: async () => [
        { name: "build", passed: false, detail: "src/App.tsx failure" },
      ],
    }),
  ).rejects.toThrow(/Verification failed/);
  expect(read(id).attempts).toBe(0);
  expect(taskFor(id, 1).diagnostics).toEqual(["build: src/App.tsx failure"]);
  expect(read(id).output).toBeUndefined();
}, 20000);

it("preserves requirement citations while reducing long inputs and rejects cross-page citations", async () => {
  const { analystContext } = await import("../../src/cleanroom/context.js");
  const rows = Array.from({ length: 20 }, (_, i): [number, string, string] => [
    i,
    "example",
    "x".repeat(1000),
  ]);
  const summary = (i: number) => ({
    points: [{ support: [i], text: "Observed behavior" }],
    excludedNames: [],
  });
  const context = await analystContext(
    rows,
    [1, 18],
    model([summary(1), summary(18)]),
  );
  expect(context.facts).toEqual([...summary(1).points, ...summary(18).points]);
  await expect(
    analystContext(rows, [1, 18], model([summary(18), summary(1)])),
  ).rejects.toThrow(/coverage/);
});
