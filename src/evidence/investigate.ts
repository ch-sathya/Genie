import { approvedEvidence } from "../orchestration/index.js";
import { path, read } from "../checkpoints/index.js";
import { ensure, json } from "../domain/fs.js";
import type { Evidence } from "./types.js";
import type { Spec } from "../cleanroom/index.js";

export async function search(
  e: Evidence,
  query: string,
  offset = 0,
  limit = 20,
) {
  const terms = query.match(/[\p{L}\p{N}_]+/gu);
  ensure(terms?.length && terms.length <= 16, "Enter 1 to 16 search terms");
  const { DatabaseSync } = await import("node:sqlite");
  // Rebuild from the approved snapshot (at most 3000 facts). No stale index on disk.
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE VIRTUAL TABLE evidence USING fts5(source, location, method, observation)",
    );
    const insert = db.prepare(
      "INSERT INTO evidence(rowid,source,location,method,observation) VALUES(?,?,?,?,?)",
    );
    const paths = new Map(e.artifacts.map((a) => [a.id, a.path]));
    e.facts.forEach((f, i) =>
      insert.run(
        i + 1,
        paths.get(f.artifact) ?? "",
        f.location,
        f.method,
        f.observation,
      ),
    );
    const matches = db
      .prepare(
        "SELECT rowid FROM evidence WHERE evidence MATCH ? ORDER BY rank,rowid",
      )
      .all(terms.map((t) => '"' + t + '"*').join(" AND "));
    return {
      id: e.id,
      total: matches.length,
      offset,
      facts: matches
        .slice(offset, offset + limit)
        .map((r) => e.facts[Number(r.rowid) - 1]!),
    };
  } finally {
    db.close();
  }
}
export function relationships(
  e: Evidence,
  node?: string,
  offset = 0,
  limit = 20,
) {
  const edges = e.inferred.filter(
    (v) =>
      !node || v.from === node || v.to === node || v.support.includes(node),
  );
  return {
    id: e.id,
    total: edges.length,
    offset,
    inferred: edges.slice(offset, offset + limit),
  };
}
export function investigation(run: string) {
  const e = approvedEvidence(run),
    state = read(run);
  const traces = ["created", "analyzed"].includes(state.stage)
    ? []
    : json<{ spec: Spec }>(path(run, "design.json")).spec.behaviors.map(
        (b) => ({
          behavior: b.behavior,
          support: b.support.map((i) => e.facts[i]!.id),
        }),
      );
  const steps = [];
  if (e.unknowns.length)
    steps.push(
      "Review unresolved observations and provide missing requirements in a newly approved manifest.",
    );
  if (e.inferred.length)
    steps.push(
      "Check inferred relationships against the supporting observations.",
    );
  if (state.stage === "analyzed")
    steps.push(
      "Review requirements, then create a specification with genie spec --run " +
        run,
    );
  else if (state.stage === "specified")
    steps.push("Check behavior citations, then run genie plan --run " + run);
  else steps.push("Inspect the current run with genie report --run " + run);
  return {
    id: e.id,
    stage: state.stage,
    artifacts: e.artifacts,
    factCount: e.facts.length,
    edgeCount: e.inferred.length,
    unknowns: e.unknowns,
    limitations: e.limitations,
    traces,
    steps,
  };
}

// Compare observable facts by source path, ignoring changes to unrelated bytes.
export function compareEvidence(
  before: Evidence,
  after: Evidence,
  offset = 0,
  limit = 20,
) {
  function index(e: Evidence) {
    const paths = new Map(e.artifacts.map((a) => [a.id, a.path]));
    const occurrences = new Map<string, number>();
    return new Map(
      e.facts.map((fact) => {
        const path = paths.get(fact.artifact) ?? fact.artifact;
        const key = JSON.stringify([path, fact.method, fact.observation]);
        const ordinal = occurrences.get(key) ?? 0;
        occurrences.set(key, ordinal + 1);
        return [key + ordinal, { path, fact }] as const;
      }),
    );
  }
  const left = index(before),
    right = index(after);
  const removed = [...left]
    .filter(([key]) => !right.has(key))
    .map(([, v]) => ({ ...v, change: "removed" as const }));
  const added = [...right]
    .filter(([key]) => !left.has(key))
    .map(([, v]) => ({ ...v, change: "added" as const }));
  return {
    before: before.id,
    after: after.id,
    added: added.length,
    removed: removed.length,
    offset,
    changes: [...removed, ...added].slice(offset, offset + limit),
  };
}
