import { Builder } from "./game.js";
import type { Game } from "../src/games/index.js";
import { CloudStudio, Login } from "./chat.js";
import { cloud } from "./client.js";
import { Trash2, History } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Gamepad2,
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
  windows: boolean;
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
  return <img className="lamp" alt="" src="/lamp.svg" />;
}
function Results({ w }: { w: Wish }) {
  const url = (file: string) => "/file/" + w.id + "/" + file;
  const names = w.artifacts.map((a) => a.name),
    game = names.find((n) => n === "game.html" || n === "snake.html"),
    movie = names.find((f) => /^result\.(mp4|webm)$/.test(f)),
    image = names.find((f) => /\.(jpg|png)$/.test(f)),
    audio = names.find((f) => /\.(wav|mp3)$/.test(f));
  return (
    <div className="results">
      {game && (
        <iframe
          title="Play game"
          className="play"
          sandbox="allow-scripts"
          src={"/play/" + w.id + "/" + game}
        />
      )}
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
  const [query, search] = useState(""),
    [removing, remove] = useState(""),
    [exports, erase] = useState(false);
  async function deleteWishes() {
    wait(true);
    try {
      await api("/history/delete", { id: removing, confirmed: true, exports });
      update(await api<Home>("/home"));
      if (removing === "all" || removing === view) navigate("");
      remove("");
    } catch (e) {
      warn(failure(e));
      remove("");
    } finally {
      erase(false);
      wait(false);
    }
  }
  const w = data.history.find((v) => v.id === view);
  function navigate(id: string, record = true) {
    if (record && id !== view)
      history.pushState({ view: id }, "", location.pathname);
    window.scrollTo(0, 0);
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
    history.replaceState({ view: home.initial ?? "" }, "", location.pathname);
    const resize = () => {
      if (window.innerWidth > 850) toggle(false);
    };
    window.addEventListener("resize", resize);
    const back = (e: PopStateEvent) => navigate(e.state?.view ?? "", false);
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
    };
    window.addEventListener("popstate", back);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("popstate", back);
      window.removeEventListener("keydown", dismiss);
    };
  }, []);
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
  async function submit(path: string, game?: Game) {
    wait(true);
    warn("");
    try {
      const recipe = !w
        ? ideas.find((a) => a.mode === mode && text === a.text && !files.length)
            ?.recipe
        : undefined;
      const job = await api<Wish>(
        path,
        game
          ? { text: "Build " + game.title, approved: true, game }
          : path === "/wish"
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
        <button
          className="brand-home"
          aria-label="Genie home"
          onClick={() => navigate("")}
        >
          <Spark />
          Genie
        </button>
        <button
          aria-label="Close menu"
          className="mobile"
          onClick={() => toggle(false)}
        >
          <X />
        </button>
      </div>
      <button className="new" onClick={() => navigate("")}>
        <Plus />
        New wish
      </button>
      <button
        aria-current={view === "game" ? "page" : undefined}
        onClick={() => navigate("game")}
      >
        <Gamepad2 />
        Game builder
      </button>
      {views.map(([name, Icon]) => (
        <button
          key={name}
          aria-current={view === name ? "page" : undefined}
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
        aria-current={view === "skills" ? "page" : undefined}
        onClick={async () => {
          try {
            update(await api<Home>("/home"));
            navigate("skills");
          } catch (e) {
            warn(failure(e));
          }
        }}
      >
        <Boxes />
        Skill library
      </button>
      <div className="historyTitle">
        <h4>Recent wishes</h4>
        <button
          disabled={!!data.active || busy || !data.history.length}
          title="Clear all wish history"
          aria-label="Clear all wish history"
          onClick={() => remove("all")}
        >
          <Trash2 />
        </button>
      </div>
      <input
        className="historyFilter"
        aria-label="Filter recent wishes"
        type="search"
        value={query}
        onChange={(e) => search(e.target.value)}
        placeholder="Filter recent wishes"
      />
      <div className="recent">
        {data.history
          .filter((a) => a.text.toLowerCase().includes(query.toLowerCase()))
          .map((a) => (
            <div key={a.id} className="threadRow">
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
              <button
                disabled={busy || !!data.active || a.status === "running"}
                title="Delete wish"
                aria-label={"Delete wish " + a.text}
                onClick={() => remove(a.id)}
              >
                <Trash2 />
              </button>
            </div>
          ))}
      </div>
      <button
        aria-current={view === "settings" ? "page" : undefined}
        className="settings"
        onClick={() => navigate("settings")}
      >
        <SlidersHorizontal />
        Settings
      </button>
    </>
  );
  const bench = views.some(([name]) => name === view);
  const special =
    view === "game" || bench || view === "settings" || view === "skills";
  return (
    <>
      {removing && (
        <dialog
          className="removal"
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          onCancel={() => {
            remove("");
            erase(false);
          }}
        >
          <h2>
            <History />{" "}
            {removing === "all"
              ? "Clear all wish history?"
              : "Delete this wish?"}
          </h2>
          <p>
            {removing === "all"
              ? "This includes older wishes outside the recent list."
              : data.history.find((a) => a.id === removing)?.text}
          </p>
          <p>
            History and unshared inputs will be removed permanently. Independent
            engineering runs and their inputs are preserved.
          </p>
          <label>
            <input
              type="checkbox"
              checked={exports}
              onChange={(e) => erase(e.target.checked)}
            />{" "}
            Also delete verified wish exports from disk
          </label>
          <div className="actions">
            <button
              disabled={busy}
              onClick={() => {
                remove("");
                erase(false);
              }}
            >
              Cancel
            </button>
            <button className="danger" disabled={busy} onClick={deleteWishes}>
              Delete permanently
            </button>
          </div>
        </dialog>
      )}
      {menu && (
        <button
          className="shade"
          aria-label="Dismiss menu"
          onClick={() => toggle(false)}
        />
      )}
      <aside id="navigation" className={menu ? "shown" : ""}>
        {nav}
      </aside>
      <main inert={menu}>
        <header>
          <button
            className="mobile"
            aria-label="Menu"
            aria-expanded={menu}
            aria-controls="navigation"
            onClick={() => toggle(true)}
          >
            <PanelLeft />
          </button>
          <span>{home.project.name}</span>
          <ChevronRight />
          {view === "game"
            ? "Game builder"
            : bench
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
          {view === "game" ? (
            <Builder
              busy={busy || !!data.active}
              build={(game) => submit("/wish", game)}
            />
          ) : bench ? (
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
                    navigate("");
                    nameSkill(create);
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
              <button
                className="deleteWish"
                disabled={busy || !!data.active || w.status === "running"}
                onClick={() => remove(w.id)}
              >
                <Trash2 />
                Delete wish
              </button>
              <div className="answer">
                <Spark />
                <h2>{w.stage}</h2>
                {w.status === "running" && <LoaderCircle className="spin" />}
              </div>
              <div className="steps">
                {w.steps.map((s, i) => (
                  <span key={i}>
                    {s === "failed" || s === "cancelled" ? (
                      <X aria-label={s} />
                    ) : i < w.steps.length - 1 || w.status === "completed" ? (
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
              {w.artifacts.some((a) => a.name === "game.html") ? (
                <button onClick={() => navigate("game")}>
                  <Gamepad2 />
                  Build another maze
                </button>
              ) : (
                w.status !== "running" && (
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
                      {home.endpoint
                        ? "I approve sending the combined request and attachment-derived data to " +
                          home.endpoint.url
                        : "I approve the combined request and these files."}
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
                )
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
                {home.windows
                  ? "Build a game, investigate files or draft a plan with your assistant."
                  : "Describe your wish and attach the files it needs."}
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
                      !busy &&
                      !data.active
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
                        approve(false);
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
              {home.windows && mode !== "auto" && (
                <p>
                  Full software builds, media exports and table skills require
                  the Linux toolchain. Use Game builder for a playable maze or
                  AI assistant for a plan.
                </p>
              )}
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
                <button onClick={() => navigate("game")}>
                  <Gamepad2 />
                  Build a game
                </button>
                {home.windows ? (
                  <>
                    <button onClick={() => navigate("AI assistant")}>
                      <MessageSquare />
                      Draft a plan
                    </button>
                    <button onClick={() => navigate("Investigation")}>
                      <Boxes />
                      Investigate files
                    </button>
                  </>
                ) : (
                  ideas.map(({ name, icon: Icon, text, mode }) => (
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
                  ))
                )}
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
let expired = false;
if (cloud)
  window.addEventListener("genie-login", () => {
    expired = true;
    root.render(<Login />);
  });
login()
  .then(() => api<Home | Parameters<typeof CloudStudio>[0]["home"]>("/home"))
  .then((home) => {
    if (!expired)
      root.render(
        "cloud" in home ? <CloudStudio home={home} /> : <Studio home={home} />,
      );
  })
  .catch((e) => {
    if (!expired) root.render(<p role="alert">{failure(e)}</p>);
  });
