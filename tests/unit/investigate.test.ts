import { expect, it } from "vitest";
import { specify } from "../../src/cleanroom/index.js";
import { designPlan } from "../../src/generation/plan.js";
import type { Model } from "../../src/domain/types.js";
import { analyze } from "../../src/analysis/index.js";
import { hash } from "../../src/domain/fs.js";
import {
  compareEvidence,
  relationships,
  search,
} from "../../src/evidence/investigate.js";
import { conversation } from "../../src/inference/chat.js";
import { nativeAsk } from "../../src/inference/native.js";
import { settings } from "../../src/authorization/index.js";
import { z } from "zod";
const asset = (
  path: string,
  body: string,
  role: "requirements" | "reference",
) => ({ path, role, bytes: Buffer.from(body), hash: hash(body) });
it("links Python declarations and imports to searchable facts without execution", async () => {
  const { evidence: e } = await analyze([
    asset("spec.md", "List items", "requirements"),
    asset(
      "app.py",
      'import os\nraise Exception()\nclass Service: pass\n@app.get("/items")\nasync def listing(): pass',
      "reference",
    ),
  ]);
  expect(e.facts.some((f) => f.observation.includes("listing"))).toBe(true);
  if (!e.limitations.some((x) => x.includes("fallback")))
    expect(e.facts.some((f) => f.observation === "GET /items")).toBe(true);
  expect((await search(e, "list", 0, 1)).facts).toHaveLength(1);
  expect((await search(e, "list", 1)).facts.length).toBeGreaterThan(0);
  await expect(search(e, "***")).rejects.toThrow();
  expect(relationships(e, e.inferred[0]!.support[0]).total).toBe(1);
  expect(relationships(e, "missing").total).toBe(0);
});
it("rejects blank chat and cancellation before loading weights", async () => {
  expect(conversation.safeParse({ text: " " }).success).toBe(false);
  await expect(
    nativeAsk(
      settings(),
      "missing",
      { tokens: 0 },
      AbortSignal.abort(),
      () => {},
      "",
      {},
      z.string(),
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
});

it("maps a compact response to cited acceptance checks and both entry points", async () => {
  const c = settings();
  const { files, evidence } = await analyze([
    asset("spec.md", "Click Check to see Ready", "requirements"),
  ]);
  const model: Model = {
    compact: true,
    async ask<T>(_system: string, _data: unknown, schema: z.ZodType<T>) {
      return schema.parse({
        blocker: "",
        excludedNames: [],
        behavior: "Show service availability",
        valid: {
          method: "GET",
          path: "/status",
          jsonBody: "",
          response: "Ready",
          status: "200",
        },
        invalid: {
          method: "GET",
          path: "/invalid",
          jsonBody: "",
          response: "Invalid",
          status: "400",
        },
        ui: [{ action: "click", label: "Check", value: "" }],
        visibleText: "Ready",
      });
    },
  };
  const { spec } = await specify(evidence, files, c, model);
  expect(spec.behaviors[0]).toMatchObject({ support: [0] });
  expect(spec.behaviors[0]?.checks.map((q) => q.action)).toEqual([
    "GET",
    "GET",
    "click",
    "see",
  ]);
  const plan = await designPlan(c, spec, model);
  expect(plan.modules[0]?.files).toEqual([
    "web/src/App.tsx",
    "backend/app/main.py",
  ]);
});

it("compares repeated observations independently of file hashes and line shifts", async () => {
  const get = async (body: string) =>
    (await analyze([asset("spec.md", body, "requirements")])).evidence;
  const delta = compareEvidence(
    await get("Stay\nStay\nOld"),
    await get("New\nStay"),
  );
  expect(delta).toMatchObject({ removed: 2, added: 1 });
  expect(delta.changes.map((c) => c.fact.observation)).toEqual([
    "Stay",
    "Old",
    "New",
  ]);
});
