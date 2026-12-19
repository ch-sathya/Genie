import { Chat } from "./chat.js";
import { useEffect, useState } from "react";
import { Lab } from "./lab.js";
import { Microscope, Wrench, Bot, Network, Cpu, Activity } from "lucide-react";
import { api, failure } from "./client.js";
import type { compareEvidence } from "../src/evidence/investigate.js";
import type { Evidence, Fact } from "../src/evidence/types.js";
import type { investigation } from "../src/evidence/investigate.js";
import type { doctor } from "../src/commands/runtime.js";
import type { Settings } from "../src/domain/types.js";
import type { Plan } from "../src/generation/plan.js";
import type { chat } from "../src/inference/chat.js";
export const views = [
  ["AI assistant", Bot],
  ["Analysis Lab", Microscope],
  ["Investigation", Network],
  ["Tool manager", Wrench],
  ["Model manager", Cpu],
  ["System health", Activity],
] as const;
type Snapshot = Evidence & {
  run: string;
  summary: ReturnType<typeof investigation>;
};
type Health = Awaited<ReturnType<typeof doctor>> & {
  inference: Settings["inference"];
  api?: Settings["endpoint"];
};
type Run = { id: string; label: string; stage: string };
type Reply = Awaited<ReturnType<typeof chat>> & { question: string };
function download(s: Snapshot, format: string) {
  const text =
    format === "json"
      ? JSON.stringify(s, null, 2)
      : [
          "# Investigation " + s.run,
          "## Sources",
          ...s.artifacts.map((a) => a.id + " " + a.path),
          "## Observations",
          ...s.facts.map(
            (f) =>
              f.id + " " + f.artifact + " " + f.location + " " + f.observation,
          ),
          "## Inferred relationships",
          ...s.inferred.map(
            (e) =>
              e.from +
              " " +
              e.relation +
              " " +
              e.to +
              " via " +
              e.support.join(", "),
          ),
          "## Behavior support",
          ...s.summary.traces.map(
            (t) => t.behavior + " " + t.support.join(", "),
          ),
          "## Unknowns",
          ...s.unknowns,
          "## Limitations",
          ...s.limitations,
          "## Next steps",
          ...s.summary.steps,
        ]
          .map((line) =>
            line.startsWith("#")
              ? line
              : "    " + line.replace(/\n/g, "\n    "),
          )
          .join("\n\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = s.run + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Workbench({
  view,
  models,
  endpoint,
}: {
  view: string;
  models: string[];
  endpoint?: string;
}) {
  const [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [text, set] = useState(""),
    [history, append] = useState<Reply[]>([]),
    [health, update] = useState<Health>(),
    [runs, list] = useState<Run[]>([]),
    [snapshot, show] = useState<Snapshot>(),
    [matches, filter] = useState<Fact[]>(),
    [node, focus] = useState(""),
    [plan, display] = useState<Plan>(),
    [baseline, setBaseline] = useState(""),
    [diff, setDiff] = useState<ReturnType<typeof compareEvidence>>(),
    [page, move] = useState(0);
  async function act(fn: () => Promise<void>) {
    wait(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(failure(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void act(async () => {
      if (view === "Analysis Lab" || view === "Tool manager") return;
      if (view === "Investigation") list(await api("/runs"));
      else if (view !== "AI assistant") update(await api("/health"));
    });
  }, [view]);
  async function ask(question: string, plan = false) {
    const response = await api<Awaited<ReturnType<typeof chat>>>("/chat", {
      text: question,
      plan,
      history: history
        .slice(-4)
        .map(({ question, answer }) => ({ question, answer })),
    });
    append([...history, { question, ...response }]);
    set("");
  }
  async function load(id: string) {
    show(await api<Snapshot>("/snapshot", id));
    set("");
    filter(undefined);
    focus("");
    move(0);
    display(undefined);
    setBaseline("");
    setDiff(undefined);
  }
  if (view === "Analysis Lab" || view === "Tool manager")
    return <Lab tools={view === "Tool manager"} />;
  const s = snapshot;
  function compare(offset: number) {
    if (!baseline || !s) return;
    return act(async () => {
      const changes = await api<ReturnType<typeof compareEvidence>>(
        "/investigate",
        {
          command: "compare_runs",
          args: { baseline, run: s.run, offset, limit: 10 },
        },
      );
      setDiff(changes);
    });
  }
  const facts = matches ?? s?.facts ?? [];
  const label = (id: string) =>
    s?.artifacts.find((a) => a.id === id)?.path ??
    s?.facts.find((f) => f.id === id)?.observation ??
    id.slice(0, 10);
  const edges =
    s?.inferred.filter(
      (e) => !node || [e.from, e.to, ...e.support].includes(node),
    ) ?? [];
  return (
    <div className="bench">
      <h1>{view}</h1>
      {view === "AI assistant" && <Chat endpoint={endpoint} />}
      {health && view === "System health" && (
        <>
          <p>
            Built-in games and static analysis work independently of the Linux
            build and media tools.
          </p>
          <p>Node {health.node} · Local prerequisites</p>
          {Object.entries(health.capabilities).map(([k, v]) => (
            <div className="sheet" key={k}>
              <strong>{k}</strong> · {v ? "Available" : "Setup needed"}
            </div>
          ))}
          {[...health.problems, ...health.warnings].map((p) => (
            <p key={p}>{p}</p>
          ))}
        </>
      )}
      {health && view === "Model manager" && (
        <div className="sheet">
          {health.api ? (
            <>
              <h3>{health.api.model}</h3>
              <p>
                {health.api.provider} via {health.api.url}
              </p>
              <p>
                Context limit {health.api.contextSize} tokens. Change provider
                settings in the launch environment and restart Studio.
              </p>
            </>
          ) : (
            <>
              <h3>{health.inference.modelPath}</h3>
              {health.gguf && (
                <p>
                  GGUF v{health.gguf.version} /{" "}
                  {(health.gguf.bytes / 1048576).toFixed(1)} MiB /{" "}
                  {health.gguf.tensors} tensors / {health.gguf.metadata}{" "}
                  metadata entries
                </p>
              )}
              <p>
                {health.modelValid
                  ? "GGUF header verified"
                  : "Check file and header"}{" "}
                · {health.inference.runtime ?? "docker"} ·{" "}
                {health.inference.runtime === "native"
                  ? (health.inference.contextSize ?? 4096)
                  : 32768}{" "}
                context ·{" "}
                {health.inference.runtime === "native"
                  ? (health.inference.threads ?? 2)
                  : 2}{" "}
                threads
              </p>
              <p>Installed files · {models.join(", ") || "None"}</p>
              <p>
                Edit inference settings in genie.config.json. Reapprove inputs
                after changing configuration.
              </p>
            </>
          )}
          <button
            disabled={busy || !health.capabilities.inference}
            onClick={() => act(() => ask("Reply with the single word READY"))}
          >
            Test configured model
          </button>
        </div>
      )}
      {busy && <p role="status">Working...</p>}
      {error && <p role="alert">{error}</p>}
      {[...history].reverse().map((r, i) => (
        <div key={i} className="sheet">
          <b>{r.question}</b>
          <p>{r.answer}</p>
          <small>
            {r.tokens} tokens · {r.elapsedMs} ms · {r.peakMiB} MiB process peak
          </small>
        </div>
      ))}
      {view === "Investigation" && (
        <>
          <p>
            Analyze a previously approved manifest or reopen a saved
            investigation.
          </p>
          <div className="actions">
            <input
              aria-label="Approved manifest path"
              placeholder="examples/manifest.json"
              value={text}
              onChange={(e) => set(e.target.value)}
            />
            <button
              disabled={busy || !text}
              onClick={() =>
                act(async () => {
                  const r = await api<{ id: string }>("/investigate", {
                    command: "analyze",
                    args: { manifest: text },
                  });
                  list(await api("/runs"));
                  await load(r.id);
                })
              }
            >
              Analyze
            </button>
          </div>
          <select
            aria-label="Saved investigations"
            disabled={busy}
            value={s?.run ?? ""}
            onChange={(e) => {
              const id = e.target.value;
              void act(() => load(id));
            }}
          >
            <option value="" disabled>
              Select a run
            </option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} · {r.stage} · {r.id.slice(0, 8)}
              </option>
            ))}
          </select>
          {s && (
            <div className="sheet">
              <h3>Compare snapshots</h3>
              <p>
                Choose the earlier run to review added and removed observations.
              </p>
              <select
                aria-label="Baseline investigation"
                value={baseline}
                disabled={busy}
                onChange={(e) => {
                  setBaseline(e.target.value);
                  setDiff(undefined);
                }}
              >
                <option value="">Choose a baseline</option>
                {runs
                  .filter((r) => r.id !== s.run)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} / {r.stage} / {r.id.slice(0, 8)}
                    </option>
                  ))}
              </select>
              <div className="actions">
                <button disabled={!baseline || busy} onClick={() => compare(0)}>
                  Compare runs
                </button>
              </div>
              {diff && (
                <>
                  <p role="status">
                    {diff.added} added, {diff.removed} removed
                  </p>
                  {diff.changes.map(({ change, fact, path }, i) => (
                    <div className="sheet" key={i}>
                      <b>{change}</b> / {path} / {fact.location}
                      <p>{fact.observation}</p>
                      <small>
                        {fact.method} / {fact.id.slice(0, 12)}
                      </small>
                    </div>
                  ))}
                  {diff.added + diff.removed > 10 && (
                    <div className="actions">
                      <button
                        disabled={busy || diff.offset === 0}
                        onClick={() => compare(diff.offset - 10)}
                      >
                        Previous changes
                      </button>
                      <button
                        disabled={
                          busy || diff.offset + 10 >= diff.added + diff.removed
                        }
                        onClick={() => compare(diff.offset + 10)}
                      >
                        Next changes
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {s && (
            <Research
              key={s.run}
              snapshot={s}
              onSearch={(query) =>
                act(async () => {
                  const r = query
                    ? await api<{ facts: Fact[]; total: number }>(
                        "/investigate",
                        {
                          command: "search_evidence",
                          args: { run: s.run, query, limit: 50 },
                        },
                      )
                    : undefined;
                  filter(r?.facts);
                  move(0);
                  focus("");
                })
              }
            />
          )}
          {s && (
            <>
              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      const r = await api<{ plan: Plan }>("/investigate", {
                        command: "plan",
                        args: { run: s.run },
                      });
                      await load(s.run);
                      display(r.plan);
                    })
                  }
                >
                  Create module plan
                </button>
                {["md", "json"].map((f) => (
                  <button key={f} onClick={() => download(s, f)}>
                    Export {f.toUpperCase()}
                  </button>
                ))}
              </div>
              {plan?.modules.map((m) => (
                <div className="sheet" key={m.name}>
                  <b>{m.name}</b>
                  <p>{m.contract}</p>
                  {m.files.join(", ")}
                </div>
              ))}
              <h3>
                Observations · {facts.length}
                {matches && matches.length === 50 ? " (top 50)" : ""}
              </h3>
              {facts.slice(page, page + 10).map((f, i) => (
                <button
                  key={i}
                  className="sheet fact"
                  onClick={() => focus(f.id)}
                >
                  <small>
                    {label(f.artifact)} · {f.location} · {f.method} ·{" "}
                    {f.id.slice(0, 10)}
                  </small>
                  {f.observation}
                </button>
              ))}
              <div className="actions">
                <button disabled={!page} onClick={() => move(page - 10)}>
                  Previous
                </button>
                <button
                  disabled={page + 10 >= facts.length}
                  onClick={() => move(page + 10)}
                >
                  Next
                </button>
              </div>
              <h3>Inferred relationships · {edges.length}</h3>
              <button onClick={() => focus("")}>
                {node ? "Clear selection · " + label(node) : "All links"}
              </button>
              {edges.slice(0, 50).map((e, i) => (
                <div key={i} className="sheet">
                  <div className="actions">
                    <button onClick={() => focus(e.from)}>
                      {label(e.from)}
                    </button>
                    {e.relation} →{" "}
                    <button onClick={() => focus(e.to)}>{label(e.to)}</button>
                  </div>
                  {e.support.map((id) => (
                    <small key={id}>{label(id)} </small>
                  ))}
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
function Research({
  snapshot: s,
  onSearch,
}: {
  snapshot: Snapshot;
  onSearch: (query: string) => void;
}) {
  const [q, set] = useState("");
  return (
    <>
      <p>
        {s.run} · {s.summary.stage}
      </p>
      <div className="sheet">
        <h3>Next steps</h3>
        {s.summary.steps.map((v) => (
          <p key={v}>{v}</p>
        ))}
        <h3>Unknowns · {s.unknowns.length}</h3>
        {[...s.unknowns, ...s.limitations].map((v, i) => (
          <p key={i}>{v}</p>
        ))}
        {s.summary.traces.map((t, i) => (
          <details key={i}>
            <summary>{t.behavior}</summary>
            {t.support.map((id) => (
              <p key={id}>{s.facts.find((f) => f.id === id)?.observation}</p>
            ))}
          </details>
        ))}
      </div>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(q.trim());
        }}
      >
        <input
          aria-label="Search evidence"
          placeholder="Find observations"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <button>Search</button>
        <button
          type="button"
          onClick={() => {
            set("");
            onSearch("");
          }}
        >
          Reset
        </button>
      </form>
    </>
  );
}
