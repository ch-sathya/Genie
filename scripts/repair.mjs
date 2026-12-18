import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { authorize } from "../dist/authorization/index.js";
import { begin, execute } from "../dist/orchestration/index.js";
import { local, json, save } from "../dist/domain/fs.js";

const { spec, source } = json(local("tests/fixtures/stack.json"));
const dir = "test-" + randomUUID();
const manifest = dir + "/manifest.json";
const path = dir + "/requirements.json";
save(local(path), { requirements: ["Greet by name. Reject empty input."] });
save(local(manifest), {
  basis: "owned",
  permission: "Genie integration test only",
  purpose: "local-clean-room",
  inputs: [{ path, role: "requirements" }],
});
authorize(manifest);
const id = begin(manifest);
const broken = {
  ...source,
  "web/src/App.tsx":
    source["web/src/App.tsx"] + '\nconst invalid: number = "intentional error"',
};
const patch = (files) => ({
  files: Object.entries(files).map(([path, content]) => ({ path, content })),
});
const responses = [
  { ...spec, excludedNames: [], blockers: [] },
  patch(broken),
  patch(source),
];
const model = {
  async ask(_prompt, data, schema) {
    if (responses.length === 1) assert.match(data.errors.join(" "), /TS2322/);
    return schema.parse(responses.shift());
  },
};
try {
  const result = await execute(id, "finalized", undefined, {
    model,
    progress: (s) => console.error(s.stage, s.attempts),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.attempts, 1);
  assert(result.checks.every((c) => c.passed));
  console.log(result.checks);
  rmSync(local(result.output), { recursive: true });
} finally {
  rmSync(local(dir), { recursive: true });
}
