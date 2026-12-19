import { Wish, Artifact } from "../wishes/types.js";
import { Descriptor, SkillRef } from "../skills/index.js";
import { z } from "zod";
import { Specification } from "../cleanroom/index.js";
import { Plan, Submission, Task } from "../generation/plan.js";
import { runId, stages } from "../domain/types.js";
const manifest = z.strictObject({ manifest: z.string().min(1).max(240) });
const existing = z.strictObject({ run: runId });
const status = z.object({
  id: runId,
  stage: z.enum(stages),
  status: z.enum(["running", "failed", "cancelled", "paused", "completed"]),
  tokens: z.number(),
  attempts: z.number(),
  elapsedMs: z.number(),
  revision: z.number(),
  modules: z.object({ completed: z.number(), total: z.number() }).optional(),
  error: z.string().optional(),
  output: z.string().optional(),
  checks: z.array(
    z.object({ name: z.string(), passed: z.boolean(), detail: z.string() }),
  ),
});
const tool = <I extends z.ZodObject, O extends z.ZodObject>(
  description: string,
  input: I,
  output: O,
) => ({ description, input, output });
const page = z.object({
  id: z.string(),
  total: z.number(),
  offset: z.number(),
  facts: z.array(
    z.object({
      id: z.string(),
      artifact: z.string(),
      location: z.string(),
      method: z.string(),
      observation: z.string(),
    }),
  ),
  inferred: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      relation: z.string(),
      support: z.array(z.string()),
    }),
  ),
  limitations: z.array(z.string()),
  unknowns: z.array(z.string()),
});
const paged = existing.extend({
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(50).default(20),
});
const steps = z.object({ id: z.string(), steps: z.array(z.string()) });
export const contracts = {
  compare_runs: tool(
    "Compare observations in two approved runs",
    paged.extend({ baseline: runId }),
    z.object({
      before: z.string(),
      after: z.string(),
      added: z.number(),
      removed: z.number(),
      offset: z.number(),
      changes: z.array(
        z.object({
          change: z.enum(["removed", "added"]),
          path: z.string(),
          fact: page.shape.facts.element,
        }),
      ),
    }),
  ),
  assist: tool(
    "Send a question or draft plan to the configured model",
    z.strictObject({
      text: z.string().trim().min(1).max(6000),
      plan: z.boolean().default(false),
    }),
    z.object({
      answer: z.string(),
      tokens: z.number(),
      elapsedMs: z.number(),
      peakMiB: z.number(),
    }),
  ),
  search_evidence: tool(
    "Search approved observations by word prefix",
    paged.extend({ query: z.string().trim().min(1).max(200) }),
    page.pick({ id: true, total: true, offset: true, facts: true }),
  ),
  get_relationships: tool(
    "Inspect inferred links by node or supporting fact",
    paged.extend({ node: z.string().max(128).optional() }),
    page.pick({ id: true, total: true, offset: true, inferred: true }),
  ),
  next_steps: tool("Suggest the next investigation steps", existing, steps),
  investigation_summary: tool(
    "Review provenance, coverage and unknowns",
    existing,
    steps.extend({
      stage: z.enum(stages),
      artifacts: z.array(
        z.object({ id: z.string(), path: z.string(), role: z.string() }),
      ),
      factCount: z.number(),
      edgeCount: z.number(),
      limitations: page.shape.limitations,
      unknowns: page.shape.unknowns,
      traces: z.array(
        z.object({ behavior: z.string(), support: z.array(z.string()) }),
      ),
    }),
  ),
  wish: tool("Start or resume an operator-approved local wish", existing, Wish),
  wish_status: tool("Inspect progress and acceptance results", existing, Wish),
  wish_cancel: tool(
    "Cancel a running wish",
    existing,
    z.object({ id: runId, cancellationRequested: z.boolean() }),
  ),
  artifacts: tool(
    "Verify and list wish outputs",
    existing,
    z.object({
      id: runId,
      files: z.array(Artifact.extend({ path: z.string() })),
    }),
  ),
  skills_list: tool(
    "List installed local skills",
    z.strictObject({}),
    z.object({ skills: z.array(Descriptor) }),
  ),
  skills_create: tool(
    "Execute a previously approved skill creation wish",
    existing,
    Wish,
  ),
  skills_verify: tool(
    "Run isolated regression cases",
    z.strictObject({ skill: SkillRef }),
    z.object({ skill: SkillRef, passed: z.boolean() }),
  ),
  doctor: tool(
    "Check local readiness",
    z.strictObject({}),
    z.object({
      ready: z.boolean(),
      modelValid: z.boolean(),
      gguf: z
        .object({
          bytes: z.number(),
          version: z.number(),
          tensors: z.string(),
          metadata: z.string(),
        })
        .optional(),
      provider: z.string(),
      model: z.string(),
      endpoint: z.string().optional(),
      capabilities: z.object({
        analysis: z.boolean(),
        inference: z.boolean(),
        builds: z.boolean(),
        creative: z.boolean(),
      }),
      node: z.string(),
      problems: z.array(z.string()),
      warnings: z.array(z.string()),
    }),
  ),
  validate_authorization: tool(
    "Validate an existing approval",
    manifest,
    z.object({ approval: z.string() }),
  ),
  analyze: tool("Extract evidence for an approved manifest", manifest, status),
  get_evidence: tool(
    "Read a bounded page of evidence",
    existing.extend({
      offset: z.number().int().nonnegative().default(0),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    page,
  ),
  create_spec: tool(
    "Derive an independent behavioral specification",
    existing,
    status.extend({
      spec: Specification.omit({ excludedNames: true, blockers: true }),
    }),
  ),
  plan: tool(
    "Create or inspect a dependency-ordered implementation plan",
    existing,
    status.extend({ plan: Plan }),
  ),
  task: tool(
    "Read a scoped coding task. Index defaults to the next unfinished module",
    existing.extend({ module: Submission.shape.module.optional() }),
    Task,
  ),
  submit: tool(
    "Submit source files for a task using its current base digest",
    existing.extend(Submission.shape),
    status,
  ),
  review: tool(
    "Run the full verification suite without automatic repairs or publication",
    existing,
    status,
  ),
  generate: tool("Generate a candidate repository", existing, status),
  verify: tool("Run checks and bounded repairs", existing, status),
  run: tool("Start the autonomous workflow", manifest, status),
  status: tool("Get run state and progress", existing, status),
  resume: tool("Continue from the last checkpoint", existing, status),
  cancel: tool(
    "Request cancellation",
    existing,
    z.object({ id: runId, cancellationRequested: z.boolean() }),
  ),
  rollback: tool(
    "Restore the previous unpublished checkpoint",
    existing,
    status,
  ),
  report: tool("Read the verification report", existing, status),
};
export type Command = keyof typeof contracts;
