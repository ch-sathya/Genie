import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Boxes,
  Clapperboard,
  ArrowUp,
  Paperclip,
  SlidersHorizontal,
  Download,
  Check,
  LoaderCircle,
  PanelLeft,
  Monitor,
  MessageSquare,
  Box,
  Code2,
  Image,
  ShieldCheck,
  X,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { api, login, failure } from "./client.js";
import type { Wish } from "../src/wishes/types.js";
import type { skills } from "../src/skills/index.js";
import { views, Workbench } from "./workbench.js";
import { Viewer } from "./viewer.js";
import "./studio.css";

type Home = {
  models: string[];
  endpoint?: { provider: string; url: string; model: string };
  history: Wish[];
  active: string;
  initial?: string;
  skills: ReturnType<typeof skills>;
  ready: boolean;
  model: string;
  budgets: {
    maxRuntimeSeconds: number;
    maxTokens: number;
    maxRepairAttempts: number;
  };
  project: { name: string; target: string };
};
const ideas = [
  {
    name: "Build a web app",
    icon: Code2,
    text: "Build a project tracker with deadlines, a searchable board and a weekly progress report.",
    mode: "software",
  },
  {
    name: "Render a scene",
    icon: Box,
    text: "Animate a rotating orange cube on a violet floor.",
    mode: "scene",
    recipe: {
      version: 1,
      kind: "scene",
      width: 640,
      height: 360,
      fps: 12,
      duration: 2,
      format: "mp4",
      objects: [
        {
          shape: "cube",
          location: [0, 0, 0],
          color: "#f58451",
          rotation: [20, 20, 0],
        },
        {
          shape: "plane",
          location: [0, 0, -1.65],
          scale: [15, 15, 1],
          spin: 0,
          color: "#8877ff",
        },
      ],
    },
  },
  {
    name: "Design a poster",
    icon: Image,
    text: "Make an Orbit poster with a warm orange disc on a midnight background.",
    mode: "graphic",
    recipe: {
      version: 1,
      kind: "graphic",
      width: 640,
      height: 360,
      format: "png",
      background: "#202430",
      layers: [
        {
          shape: "ellipse",
          x: 320,
          y: 180,
          width: 280,
          height: 280,
          color: "#ee7046",
        },
        {
          shape: "text",
          text: "Orbit",
          height: 88,
          x: 200,
          y: 210,
          color: "#ffffff",
        },
      ],
    },
  },
];
function Spark() {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ink" x2=".8" y2="1">
          <stop stopColor="#e4d7ff" />
          <stop offset=".5" stopColor="#b998ff" />
          <stop offset="1" stopColor="#7556ec" />
        </linearGradient>
      </defs>
      <path
        fill="url(#ink)"
        d="M30 3C34 24 37 27 56 32 37 36 34 40 30 61 25 40 22 37 3 32 22 27 25 24 30 3Z"
      />
      <path
        fill="#e5d5ff"
        d="M51 1q1 10 11 11-10 1-11 11-1-10-11-11Q50 11 51 1Z"
      />
    </svg>
  );
}
function Results({ w }: { w: Wish }) {
  const url = (file: string) => "/file/" + w.id + "/" + file;
  const names = w.artifacts.map((a) => a.name),
    movie = names.find((f) => /^result\.(mp4|webm)$/.test(f)),
    image = names.find((f) => /\.(jpg|png)$/.test(f)),
    audio = names.find((f) => /\.(wav|mp3)$/.test(f));
  return (
    <div className="results">
      {movie ? (
        <video controls src={url(movie)} />
      ) : image ? (
        <img alt="Verified render" src={url(image)} />
      ) : null}
      {names.includes("scene.glb") && <Viewer src={url("scene.glb")} />}
      {audio && <audio controls src={url(audio)} />}
      {w.mode === "editor" && (
        <a className="new" href="/editor">
          Open video editor <ChevronRight />
        </a>
      )}
      <div className="downloads">
        {w.artifacts.map((a) => (
          <a href={url(a.name)} download={a.name} key={a.name}>
            <Download />
            {a.name}
            <small>{Math.ceil(a.bytes / 1024)} KB</small>
          </a>
        ))}
      </div>
      <details>
        <summary>Verification · {w.checks.length} checks</summary>
        {w.checks.map((c, i) => (
          <p key={i}>{c}</p>
        ))}
      </details>
    </div>
  );
}
function Studio({ home }: { home: Home }) {
  const [data, update] = useState(home),
    [view, open] = useState(home.initial ?? ""),
    [menu, toggle] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [text, write] = useState(""),
    [mode, choose] = useState("auto"),
    [files, attach] = useState<File[]>([]),
    [approved, approve] = useState(false),
    [skill, useSkillRef] = useState(""),
    [create, nameSkill] = useState(""),
    [seconds, limit] = useState(home.budgets.maxRuntimeSeconds);
  const [model, pick] = useState(""),
    [tokens, budget] = useState(home.budgets.maxTokens);
  const input = useRef<HTMLTextAreaElement>(null);
  const w = data.history.find((v) => v.id === view);
  function navigate(id: string) {
    open(id);
    toggle(false);
    warn("");
    write("");
    approve(false);
    attach([]);
    choose("auto");
    useSkillRef("");
    nameSkill("");
  }
  useEffect(() => {
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const result = await api<Pick<Home, "history" | "active">>("/history");
        if (!stopped) update((v) => ({ ...v, ...result }));
      } catch (e) {
        warn(failure(e));
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      stopped = true;
    };
  }, []);
  async function submit(path: string) {
    wait(true);
    warn("");
    try {
      const recipe = !w
        ? ideas.find((a) => a.mode === mode && text === a.text && !files.length)
            ?.recipe
        : undefined;
      const job = await api<Wish>(
        path,
        path === "/wish"
          ? {
              text: w ? w.text + "\nRevision request: " + text : text,
              approved,
              mode,
              seconds,
              model: model || undefined,
              tokens,
              skill: skill || undefined,
              create: create || undefined,
              recipe,
            }
          : view,
        files,
      );
      if (path !== "/cancel") {
        update(await api<Home>("/home"));
        navigate(job.id);
      }
    } catch (e) {
      warn(failure(e));
    } finally {
      wait(false);
    }
  }
  const nav = (
    <>
      <div className="brand">
        <Spark />
        Genie
        <button className="mobile" onClick={() => toggle(false)}>
          <X />
        </button>
      </div>
      <button className="new" onClick={() => navigate("")}>
        <Plus />
        New wish
      </button>
      {views.map(([name, Icon]) => (
        <button
          key={name}
          className={view === name ? "selected" : ""}
          onClick={() => navigate(name)}
        >
          <Icon />
          {name}
        </button>
      ))}
      <a href="/editor">
        <Clapperboard />
        Video editor
      </a>
      <button
        onClick={async () => {
          update(await api<Home>("/home"));
          navigate("skills");
        }}
      >
        <Boxes />
        Skill library
      </button>
      <h4>Recent wishes</h4>
      <div className="recent">
        {data.history.map((a) => (
          <button
            key={a.id}
            className={view === a.id ? "selected" : ""}
            onClick={() => navigate(a.id)}
          >
            {a.status === "running" ? (
              <LoaderCircle className="spin" />
            ) : (
              <MessageSquare />
            )}
            <span>{a.text}</span>
          </button>
        ))}
      </div>
      <button className="settings" onClick={() => navigate("settings")}>
        <SlidersHorizontal />
        Settings
      </button>
    </>
  );
  const bench = views.some(([name]) => name === view);
  const special = bench || view === "settings" || view === "skills";
  return (
    <>
      <aside className={menu ? "shown" : ""}>{nav}</aside>
      <main>
        <header>
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => toggle(true)}
          >
            <PanelLeft />
          </button>
          <span>{home.project.name}</span>
          <ChevronRight />
          {bench
            ? view
            : special
              ? view === "settings"
                ? "Settings"
                : "Skill library"
              : w
                ? "Wish details"
                : "New wish"}
          <small>
            <i />
            {home.endpoint
              ? home.endpoint.provider + " / " + home.model
              : "Local workspace"}
          </small>
        </header>
        <section className={w || special ? "detail" : "welcome"}>
          {bench ? (
            <Workbench
              endpoint={home.endpoint?.url}
              key={view}
              view={view}
              models={home.models}
            />
          ) : view === "settings" ? (
            <>
              <h1>Local settings</h1>
              <div className="sheet">
                <h3>
                  <Monitor /> Model
                </h3>
                {home.endpoint ? (
                  <p>
                    {home.model} via {home.endpoint.url}. Requests use this
                    endpoint.
                  </p>
                ) : (
                  <>
                    <p>
                      llama.cpp · {home.model} ·{" "}
                      {home.ready ? "Weights present" : "Weights missing"}
                    </p>
                    <label>
                      Model for new wishes{" "}
                      <select
                        value={model}
                        onChange={(e) => pick(e.target.value)}
                      >
                        <option value="">Configured default</option>
                        {home.models.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <p>
                      Place GGUF files in models/ before opening Studio. These
                      choices apply to this tab.
                    </p>
                  </>
                )}
                <h3>Budgets</h3>
                <p>
                  {home.budgets.maxTokens.toLocaleString()} tokens ·{" "}
                  {home.budgets.maxRepairAttempts} repairs
                </p>
                <label>
                  Token limit{" "}
                  <input
                    type="number"
                    value={tokens}
                    min={1}
                    max={home.budgets.maxTokens}
                    onChange={(e) => budget(+e.target.value)}
                  />
                </label>
                <label>
                  Time limit per wish in seconds{" "}
                  <input
                    type="number"
                    min={1}
                    max={home.budgets.maxRuntimeSeconds}
                    value={seconds}
                    onChange={(e) => limit(+e.target.value)}
                  />
                </label>
              </div>
            </>
          ) : view === "skills" ? (
            <>
              <h1>Skill library</h1>
              <div className="sheet">
                <label>
                  Create a local table skill
                  <input
                    placeholder="skill-name"
                    value={create}
                    onChange={(e) => nameSkill(e.target.value)}
                  />
                </label>
                <button
                  disabled={!create}
                  onClick={() => {
                    open("");
                    choose("data");
                  }}
                >
                  Describe skill <ChevronRight />
                </button>
              </div>
              <div className="library">
                {data.skills.map((s) => (
                  <div key={s.name + s.version} className="sheet">
                    <h3>{s.name}</h3>
                    {s.capability}
                    <p>
                      {s.tool} · {s.output}
                    </p>
                    <small>{s.acceptance}</small>
                    {s.version.length > 1 && (
                      <button
                        onClick={() => {
                          navigate("");
                          useSkillRef(s.name + "@" + s.version);
                          choose("data");
                          write(s.capability);
                        }}
                      >
                        Use {s.version.slice(0, 8)}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : w ? (
            <>
              <div className="request">{w.text}</div>
              <div className="answer">
                <Spark />
                <h2>{w.stage}</h2>
                {w.status === "running" && <LoaderCircle className="spin" />}
              </div>
              <div className="steps">
                {w.steps.map((s, i) => (
                  <span key={i}>
                    {i < w.steps.length - 1 || w.status === "completed" ? (
                      <Check />
                    ) : (
                      ""
                    )}
                    {s}
                  </span>
                ))}
              </div>
              {w.error && <p role="alert">{w.error}</p>}
              {w.status === "running" && (
                <button onClick={() => submit("/cancel")}>Cancel</button>
              )}
              {w.status !== "completed" && !data.active && (
                <button onClick={() => submit("/resume")}>
                  <RotateCcw />
                  Resume
                </button>
              )}
              {w.status === "completed" && <Results w={w} />}
              {w.status !== "running" && (
                <div className="sheet">
                  <h3>Follow up</h3>
                  <textarea
                    placeholder="Describe a change…"
                    aria-label="Follow up"
                    value={text}
                    onChange={(e) => {
                      write(e.target.value);
                      approve(false);
                    }}
                  />
                  <p>
                    A new run uses the previous request and your changes.
                    Reattach any files it needs.
                  </p>
                  <label className="approve">
                    <input
                      type="checkbox"
                      checked={approved}
                      onChange={(e) => approve(e.target.checked)}
                    />
                    I approve the combined request and these files.
                  </label>
                  <input
                    aria-label="Reattach files"
                    type="file"
                    multiple
                    onChange={(e) => {
                      attach(Array.from(e.target.files ?? []));
                      approve(false);
                    }}
                  />
                  <button
                    className="new"
                    disabled={
                      !approved || busy || !text.trim() || !!data.active
                    }
                    onClick={() => submit("/wish")}
                  >
                    Send follow-up
                    <ChevronRight />
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="greeting">
              <div className="emblem">
                <Spark />
              </div>
              <h1>
                What would you like to <em>create?</em>
              </h1>
              <p>
                Describe your wish, attach your files, and build on this
                machine.
              </p>
            </div>
          )}
          {!special && !w && (
            <>
              <div
                className="composer"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  attach([...files, ...e.dataTransfer.files]);
                  approve(false);
                }}
              >
                <textarea
                  ref={input}
                  value={text}
                  onChange={(e) => {
                    write(e.target.value);
                    approve(false);
                  }}
                  placeholder="I wish for…"
                  aria-label="Wish"
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      (e.ctrlKey || e.metaKey) &&
                      approved &&
                      text.trim() &&
                      !busy
                    )
                      void submit("/wish");
                  }}
                />
                <div className="chips">
                  {files.map((f, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        attach(files.toSpliced(i, 1));
                        approve(false);
                      }}
                    >
                      {f.name}
                      <X />
                    </button>
                  ))}
                  {(create || skill) && (
                    <button
                      onClick={() => {
                        nameSkill("");
                        useSkillRef("");
                      }}
                    >
                      {create || skill.slice(0, 20)}
                      <X />
                    </button>
                  )}
                </div>
                <div className="tools">
                  <label title="Attach files">
                    <Paperclip />
                    <input
                      aria-label="Attach files"
                      type="file"
                      multiple
                      onChange={(e) => {
                        attach([...files, ...Array.from(e.target.files ?? [])]);
                        approve(false);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <select
                    aria-label="Capability"
                    value={mode}
                    disabled={!!(skill || create)}
                    onChange={(e) => {
                      choose(e.target.value);
                      approve(false);
                    }}
                  >
                    {[
                      "auto",
                      "software",
                      "editor",
                      "graphic",
                      "scene",
                      "video",
                      "audio",
                      "data",
                    ].map((m, i) => (
                      <option key={m} value={m}>
                        {
                          [
                            "Auto select",
                            "Software",
                            "Video editor",
                            "2D graphics",
                            "3D render",
                            "Video edit",
                            "Audio",
                            "Table skill",
                          ][i]
                        }
                      </option>
                    ))}
                  </select>
                  <button
                    className="send"
                    disabled={
                      !approved || !text.trim() || busy || !!data.active
                    }
                    aria-label="Grant wish"
                    onClick={() => submit("/wish")}
                  >
                    <ArrowUp />
                  </button>
                </div>
              </div>
              <label className="approve">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => approve(e.target.checked)}
                />
                {home.endpoint
                  ? "I authorize this wish and attachment-derived data to be sent to " +
                    home.endpoint.url
                  : "I authorize this wish and its attachments for local use."}
              </label>
              <div className="ideas">
                {ideas.map(({ name, icon: Icon, text, mode }) => (
                  <button
                    key={name}
                    onClick={() => {
                      navigate("");
                      write(text);
                      choose(mode);
                      input.current?.focus();
                    }}
                  >
                    <Icon />
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
        <footer>
          <ShieldCheck />
          {home.endpoint ? (
            <span>Inference via {home.endpoint.url}</span>
          ) : (
            <>
              Local only ·{" "}
              {home.ready
                ? "GGUF available"
                : "No GGUF loaded · presets and editor available"}
            </>
          )}
        </footer>
      </main>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
login()
  .then(() => api<Home>("/home"))
  .then((home) => root.render(<Studio home={home} />))
  .catch((e) => root.render(<p role="alert">{failure(e)}</p>));
