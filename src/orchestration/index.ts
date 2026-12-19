import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";

import { approved } from "../authorization/index.js";
import { boundedAnalysis } from "../analysis/bounded.js";
import { redact } from "../analysis/index.js";
import { specify } from "../cleanroom/index.js";
import { brand, boundary } from "../branding/index.js";
import { implement, scaffold, materialize } from "../generation/index.js";
import {
  Plan,
  designPlan,
  validatePlan,
  makeTask,
  acceptModule,
  loadSource,
  selectRepair,
  writeModule,
  type Submission,
} from "../generation/plan.js";
import { verify } from "../verification/index.js";
import { inventory } from "../security/index.js";
import { configuredModel } from "../inference/index.js";
import { create, lock, path, persist, read } from "../checkpoints/index.js";
import { atomic, ensure, hash, json, local, save } from "../domain/fs.js";
import {
  stages,
  type Stage,
  type State,
  type Model,
  type Files,
} from "../domain/types.js";
import type { Evidence } from "../evidence/types.js";

type Services = {
  model?: Model;
  inferenceBudget?: { maxTokens: number; modelPath: string };
  submission?: Submission;
  reviewOnly?: boolean;
  verify?: typeof verify;
  progress?: (s: State) => void;
};
export function begin(manifest: string) {
  const { digest } = approved(manifest);
  return create(manifest, digest);
}
class RunFailure extends Error {}
export function message(e: unknown) {
  if (e instanceof RunFailure) return e.message;
  if (e instanceof SyntaxError) return "Invalid JSON or input format";
  return redact(e instanceof Error ? e.message : "Operation failed").slice(
    0,
    600,
  );
}
export function report(id: string) {
  const s = read(id);
  return {
    ...s,
    checks: s.checks.map((v) => ({ ...v, detail: redact(v.detail) })),
  };
}
export function approvedEvidence(id: string) {
  const s = read(id);
  ensure(
    s.approval === approved(s.manifest).digest && s.stage !== "created",
    "Evidence unavailable",
  );
  return json<Evidence>(path(id, "evidence.json"));
}
export function evidencePage(id: string, offset = 0, limit = 20) {
  const e = approvedEvidence(id);
  return {
    id: e.id,
    total: e.facts.length,
    offset,
    facts: e.facts.slice(offset, offset + limit),
    inferred: e.inferred.slice(offset, offset + limit),
    limitations: e.limitations,
    unknowns: e.unknowns.slice(offset, offset + limit),
  };
}
export async function execute(
  id: string,
  goal: Stage = "finalized",
  signal = new AbortController().signal,
  services: Services = {},
) {
  const unlock = lock(id);
  try {
    const s = read(id);
    if (services.submission)
      ensure(
        s.modules && s.stage !== "finalized",
        "Plan an unpublished run first",
      );
    if (services.reviewOnly)
      ensure(
        s.revision > 0 && s.stage !== "finalized",
        "Submit all modules before review",
      );
    if (goal === "planned" && s.revision && !s.modules)
      throw Error("This run used direct generation. Start a new plan.");
    if (s.stage === "finalized") return s;
    if (goal === "verified" && s.stage === "verified") s.stage = "generated";
    const { assets, config: c, digest } = approved(s.manifest);
    ensure(digest === s.approval, "Approval changed. Start a new run.");
    if (services.inferenceBudget) {
      c.budgets.maxTokens = Math.min(
        c.budgets.maxTokens,
        services.inferenceBudget.maxTokens,
      );
      c.inference.modelPath = services.inferenceBudget.modelPath;
    }
    const remaining = c.budgets.maxRuntimeSeconds * 1000 - s.elapsedMs;
    ensure(remaining > 0, "Runtime budget exhausted");
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(remaining)]);
    let tick = performance.now();
    function checkpoint() {
      const now = performance.now();
      s.elapsedMs += Math.ceil(now - tick);
      tick = now;
      persist(s);
      services.progress?.({ ...s });
    }
    function advance(stage: Stage) {
      deadline.throwIfAborted();
      s.stage = stage;
      checkpoint();
    }
    const done = () => stages.indexOf(s.stage) >= stages.indexOf(goal);
    const model = services.model ?? configuredModel(c, s, deadline, checkpoint);
    s.status = "running";
    delete s.error;
    checkpoint();
    try {
      deadline.throwIfAborted();
      const { evidence, files } = await boundedAnalysis(assets, deadline);
      if (s.stage === "created") {
        save(path(id, "evidence.json"), evidence);
        advance("analyzed");
      } else
        ensure(
          json<Evidence>(path(id, "evidence.json")).id === evidence.id,
          "Evidence mismatch",
        );
      if (done() && goal !== "verified" && !services.submission) return s;
      if (s.stage === "analyzed") {
        const cleaned = await specify(evidence, files, c, model);
        save(path(id, "design.json"), cleaned);
        advance("specified");
      }
      if (done() && goal !== "verified" && !services.submission) return s;
      const { spec, denied } = json<Awaited<ReturnType<typeof specify>>>(
        path(id, "design.json"),
      );
      const check = boundary(files, denied);
      check(JSON.stringify({ spec, brand: brand(c) }));
      if (
        s.stage === "specified" &&
        (goal === "planned" || spec.behaviors.length > 1)
      ) {
        const plan = await designPlan(c, spec, model);
        check(JSON.stringify(plan));
        save(path(id, "plan.json"), plan);
        s.modules = { completed: 0, total: plan.modules.length };
        advance("planned");
        if (goal === "planned") return s;
      }
      const plan = s.modules
        ? Plan.parse(json(path(id, "plan.json")))
        : undefined;
      if (plan) {
        validatePlan(plan, c, spec);
        check(JSON.stringify(plan));
      }
      let source: Files = loadSource(s);
      let submission = services.submission;
      if (plan && s.modules && !s.revision) {
        while (s.modules.completed < s.modules.total) {
          deadline.throwIfAborted();
          const i = s.modules.completed;
          const task = makeTask(s, plan, spec, c, source, i);
          const patch = acceptModule(
            task,
            submission ?? (await writeModule(task, model)),
            c,
            check,
          );
          deadline.throwIfAborted();
          Object.assign(source, patch);
          save(path(id, "module-" + i + ".json"), patch);
          s.modules.completed++;
          checkpoint();
          if (submission && s.modules.completed < s.modules.total) return s;
        }
        scaffold(c, spec, source);
        save(path(id, "revision-1.json"), source);
        s.revision = 1;
        s.checks = [];
        advance("generated");
        submission = undefined;
      }
      let problems: string[] = [];
      const failures = new Set<string>();
      for (;;) {
        deadline.throwIfAborted();
        if (!s.revision || problems.length || submission) {
          if (problems.length) {
            ensure(
              s.attempts < c.budgets.maxRepairAttempts,
              "Repair budget exhausted",
            );
            s.attempts++;
            checkpoint();
          }
          let next: Files;
          if (plan) {
            const i =
              submission?.module ?? (await selectRepair(plan, problems, model));
            const task = makeTask(s, plan, spec, c, source, i);
            const patch = acceptModule(
              task,
              submission ?? (await writeModule(task, model)),
              c,
              check,
            );
            if (submission) {
              ensure(
                s.attempts < c.budgets.maxRepairAttempts,
                "Repair budget exhausted",
              );
              s.attempts++;
              submission = undefined;
            }
            next = { ...source, ...patch };
          } else next = await implement(c, spec, model, source, problems);
          check(JSON.stringify(next));
          for (const value of Object.values(next)) check(value);
          ensure(
            hash(JSON.stringify(next)) !== hash(JSON.stringify(source)),
            "Repair made no changes",
          );
          source = next;
          save(path(id, "revision-" + (s.revision + 1) + ".json"), source);
          s.revision++;
          s.checks = [];
          advance("generated");
        }
        if (goal === "generated") break;
        const tree = scaffold(c, spec, source);
        for (const value of Object.values(source)) check(value);
        const packages = inventory(tree);
        save(path(id, "sbom.json"), packages);
        const staging = path(id, "candidate-" + randomUUID());
        try {
          materialize(staging, tree, assets);
          const checks = await (services.verify ?? verify)(
            staging,
            tree,
            c,
            deadline,
          );
          ensure(checks.length > 0, "Empty verification result");
          s.checks = [
            {
              name: "branding-ip",
              passed: true,
              detail: "Passed boundary checks",
            },
            {
              name: "licenses",
              passed: true,
              detail: packages.length + " components",
            },
            ...checks,
          ];
          save(path(id, "checks-" + s.revision + ".json"), s.checks);
          atomic(
            path(id, "verification.md"),
            s.checks
              .map(
                (v) =>
                  "- " +
                  (v.passed ? "PASS " : "FAIL ") +
                  v.name +
                  " â€” " +
                  v.detail,
              )
              .join("\n") + "\n",
          );
          checkpoint();
          const failed = checks.filter((v) => !v.passed);
          if (failed.length) {
            if (services.reviewOnly)
              throw Error(
                "Verification failed. Inspect report and submit a correction.",
              );
            ensure(
              !failed.some(
                (v) => v.name === "dependencies" || /exit 125/.test(v.detail),
              ),
              "Verification infrastructure or dependency gate failed. See report.",
            );
            problems = failed.map((x) => x.name + ": " + x.detail);
            const code = hash(JSON.stringify(problems));
            ensure(!failures.has(code), "Repeated verification failure");
            failures.add(code);
            continue;
          }
          ensure(
            checks.some(
              (v) =>
                v.name === "build-types-lint-acceptance" || v.name === "build",
            ),
            "No verified build",
          );
          advance("verified");
          if (goal === "finalized") {
            ensure(
              approved(s.manifest).digest === digest,
              "Inputs changed during verification",
            );
            const out = "output/" + brand(c).slug + "-" + id;
            mkdirSync(local("output"), { recursive: true });
            ensure(!existsSync(local(out)), "Destination exists");
            deadline.throwIfAborted();
            renameSync(staging, local(out));
            s.output = out;
            s.stage = "finalized";
            s.status = "completed";
          }
          break;
        } finally {
          if (existsSync(staging))
            rmSync(staging, { recursive: true, force: true });
        }
      }
      return s;
    } catch (e) {
      s.error = message(e);
      s.status = signal.aborted ? "cancelled" : "failed";
      throw new RunFailure("Run " + id + ": " + s.error);
    } finally {
      if (s.status === "running") s.status = "paused";
      checkpoint();
    }
  } finally {
    unlock();
  }
}
export function cancel(id: string) {
  const pid = path(id, "owner");
  ensure(existsSync(pid), "Run is not active");
  atomic(path(id, "cancel"), "cancel");
  return { id, cancellationRequested: true };
}
export async function run(
  id: string,
  goal: Stage,
  signal: AbortSignal,
  services: Services = {},
) {
  const control = new AbortController(),
    file = path(id, "cancel");
  const timer = setInterval(() => {
    if (existsSync(file)) {
      rmSync(file);
      control.abort();
    }
  }, 200);
  try {
    return await execute(
      id,
      goal,
      AbortSignal.any([control.signal, signal]),
      services,
    );
  } finally {
    clearInterval(timer);
  }
}
