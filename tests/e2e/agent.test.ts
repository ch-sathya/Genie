import { it, expect } from "vitest";
import { existsSync, rmSync } from "node:fs";
import { authorize } from "../../src/authorization/index.js";
import { begin, execute } from "../../src/orchestration/index.js";
import { rollback, read } from "../../src/checkpoints/index.js";
import { local, json } from "../../src/domain/fs.js";
import type { Model, Files } from "../../src/domain/types.js";
import type { Spec } from "../../src/cleanroom/index.js";
import type { z } from "zod";
const manifest = "examples/manifest.json";
const { spec, source } = json<{ spec: Spec; source: Files }>(
  local("tests/fixtures/stack.json"),
);
function fixture() {
  authorize(manifest);
  const answers: unknown[] = [
    { ...spec, blockers: [], excludedNames: [] },
    {
      files: Object.entries({ ...source, "web/src/App.tsx": "broken" }).map(
        ([path, content]) => ({ path, content }),
      ),
    },
    {
      files: [{ path: "web/src/App.tsx", content: source["web/src/App.tsx"] }],
    },
  ];
  const model: Model = {
    async ask<T>(_s: string, data: unknown, schema: z.ZodType<T>) {
      if (answers.length < 3)
        expect(JSON.stringify(data)).not.toContain("examples/behavior");
      return schema.parse(answers.shift());
    },
  };
  return { model, id: begin(manifest) };
}
it("runs bounded repair with frozen tests and atomic output", async () => {
  const { model, id } = fixture();
  let n = 0;
  const state = await execute(id, "finalized", undefined, {
    model,
    verify: async (_, files) => {
      expect(JSON.parse(files["web/checks.json"]!)).toHaveLength(2);
      return [{ name: "build", passed: ++n === 2, detail: "syntax error" }];
    },
  });
  expect(state.status).toBe("completed");
  expect(state.attempts).toBe(1);
  const output = local(state.output!);
  expect(existsSync(output + "/web/src/App.tsx")).toBe(true);
  expect(() => rollback(id)).toThrow();
  rmSync(output, { recursive: true });
});
it("keeps failed runs private and rolls back unpublished work", async () => {
  const { model, id } = fixture();
  await expect(
    execute(id, "finalized", undefined, {
      model,
      verify: async () => [
        { name: "dependencies", passed: false, detail: "missing" },
      ],
    }),
  ).rejects.toThrow();
  expect(read(id).output).toBeUndefined();
  expect(rollback(id).stage).toBe("specified");
});
it("records cancellation and supports resuming without resetting budgets", async () => {
  const { model, id } = fixture();
  await expect(
    execute(id, "finalized", AbortSignal.abort(), { model }),
  ).rejects.toThrow();
  expect(read(id).status).toBe("cancelled");
  expect((await execute(id, "specified", undefined, { model })).stage).toBe(
    "specified",
  );
});

it("stops repeated build failures without touching the output tree", async () => {
  const { model, id } = fixture();
  await expect(
    execute(id, "finalized", undefined, {
      model,
      verify: async () => [
        { name: "build", passed: false, detail: "same failure" },
      ],
    }),
  ).rejects.toThrow(/Repeated verification/);
  expect(read(id).attempts).toBe(1);
  expect(read(id).output).toBeUndefined();
});
