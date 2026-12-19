import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Clapperboard,
  Upload,
  Undo2,
  Redo2,
  Scissors,
  Play,
  Pause,
  Type,
  Captions,
  Trash2,
  Plus,
  Download,
  Diamond,
  Film,
  Music2,
} from "lucide-react";
import { Timeline, lengthOf } from "../src/media/types.js";
import { api, login, failure } from "./client.js";
import "./editor.css";

type Clip = Timeline["clips"][number];
type Media = {
  file: File;
  url: string;
  length: number;
  audio: boolean;
  image: boolean;
};
type Output = { id: string; files: string[]; checks: string[] };
const empty = () =>
  Timeline.parse({
    kind: "video",
    version: 1,
    width: 1280,
    height: 720,
    clips: [],
  });
const restore = () => {
  try {
    return Timeline.parse(
      JSON.parse(localStorage.getItem("timeline-v1") || "null"),
    );
  } catch {
    return empty();
  }
};
const fmt = (t: number) =>
  String(Math.floor(t / 60)).padStart(2, "0") +
  ":" +
  (t % 60).toFixed(2).padStart(5, "0");
function position(c: Clip, t: number) {
  let a = { at: 0, x: c.x, y: c.y };
  for (const b of c.keyframes) {
    if (t < b.at) {
      const p = (t - a.at) / (b.at - a.at);
      return { x: a.x + p * (b.x - a.x), y: a.y + p * (b.y - a.y) };
    }
    a = b;
  }
  return a;
}
function Layer({
  source,
  c,
  time,
  playing,
  p,
}: {
  source: Media;
  c: Clip;
  time: number;
  playing: boolean;
  p: Timeline;
}) {
  const node = useRef<HTMLVideoElement>(null),
    dt = time - c.start;
  const alpha = Math.min(
    1,
    c.fadeIn ? dt / c.fadeIn : 1,
    c.fadeOut ? (c.duration - dt) / c.fadeOut : 1,
  );
  const { x, y } = position(c, dt);
  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const target = c.in + dt;
    if (Math.abs(el.currentTime - target) > (playing ? 0.15 : 0.025))
      el.currentTime = target;
    el.volume = Math.min(1, Math.max(0, alpha * c.volume));
    if (playing) void el.play().catch(() => {});
    else el.pause();
  }, [playing, dt, c, alpha]);
  const style = {
    position: "absolute" as const,
    objectFit: "contain" as const,
    width: "100%",
    height: "100%",
    left: (x / p.width) * 100 + "%",
    top: (y / p.height) * 100 + "%",
    transform: "scale(" + c.scale / (1 - c.crop / 50) + ")",
    opacity: c.audioOnly ? 0 : alpha * c.opacity,
    zIndex: c.track,
    clipPath: "inset(" + c.crop + "%)",
    filter: `brightness(${c.brightness + 1}) saturate(${c.saturation})`,
  };
  return source.image ? (
    <img style={style} src={source.url} alt="" />
  ) : (
    <video playsInline style={style} ref={node} src={source.url} />
  );
}
function Editor() {
  const [p, set] = useState(restore),
    [past, undo] = useState<Timeline[]>([]),
    [future, redo] = useState<Timeline[]>([]);
  const [media, assets] = useState<Media[]>([]),
    [i, select] = useState(0),
    [time, seek] = useState(0),
    [playing, play] = useState(false);
  const [approved, approve] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [output, publish] = useState<Output>();
  const c = p.clips[i],
    duration = lengthOf(p),
    span = Math.max(duration, 1);
  useEffect(() => {
    localStorage.setItem("timeline-v1", JSON.stringify(p));
    publish(undefined);
  }, [p]);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - time * 1000;
    let token = 0;
    function frame() {
      const now = (performance.now() - start) / 1000;
      seek(Math.min(duration, now));
      if (now < duration) token = requestAnimationFrame(frame);
      else play(false);
    }
    token = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(token);
  }, [playing, duration]);
  function edit(patch: Partial<Timeline>) {
    play(false);
    undo([...past.slice(-49), p]);
    redo([]);
    set({ ...p, ...patch });
    warn("");
  }
  function clip(changes: Partial<Clip>) {
    edit({
      clips: p.clips.map((a, k) => (i === k ? { ...a, ...changes } : a)),
    });
  }
  async function add(files: File[]) {
    try {
      if (!approved) throw Error("Authorize your files to import media.");
      const list = [...media];
      for (const file of files) {
        const url = URL.createObjectURL(file),
          image = file.type.startsWith("image/"),
          audio = file.type.startsWith("audio/");
        const length = image
          ? 5
          : await new Promise<number>((ok, no) => {
              const el = document.createElement("video");
              el.onloadedmetadata = () =>
                Number.isFinite(el.duration)
                  ? ok(el.duration)
                  : no(Error("Invalid duration"));
              el.onerror = () => no(Error("Unsupported preview format"));
              el.src = url;
            });
        list.push({ file, url, length, image, audio });
      }
      assets(list);
      warn("");
    } catch (e) {
      warn(failure(e));
    }
  }
  function insert(m: Media, index: number) {
    const track = m.audio ? 2 : 0;
    const next = Timeline.parse({
      ...p,
      clips: [
        ...p.clips,
        {
          asset: index,
          start: duration,
          track,
          duration: Math.min(600, m.length),
          audioOnly: m.audio,
        },
      ],
    });
    select(p.clips.length);
    edit(next);
  }
  function split() {
    if (!c) return;
    const at = time - c.start;
    if (at < 0.1 || c.duration - at < 0.1) {
      warn("Place the playhead inside the selected clip.");
      return;
    }
    const { x, y } = position(c, at),
      mid = { x, y };
    const left = {
      ...c,
      duration: at,
      fadeIn: Math.min(c.fadeIn, at),
      fadeOut: 0,
      keyframes: [...c.keyframes.filter((f) => f.at < at), { at, ...mid }],
    };
    const right = {
      ...c,
      ...mid,
      start: time,
      in: c.in + at,
      duration: c.duration - at,
      fadeIn: 0,
      fadeOut: Math.min(c.fadeOut, c.duration - at),
      keyframes: c.keyframes
        .filter((f) => f.at > at)
        .map((f) => ({ ...f, at: f.at - at })),
    };
    edit({ clips: p.clips.toSpliced(i, 1, left, right) });
  }
  function title(caption: boolean) {
    edit({
      titles: [
        ...p.titles,
        {
          caption,
          text: caption ? "Caption" : "Title",
          start: time,
          duration: 2,
          x: 0,
          y: 0,
          size: caption ? 32 : 72,
          color: "#ffffff",
        },
      ],
    });
  }
  async function render() {
    wait(true);
    play(false);
    warn("");
    try {
      if (!approved) throw Error("Authorize this project before export.");
      publish(
        await api<Output>(
          "/render",
          { recipe: Timeline.parse(p), approved },
          media.map((m) => m.file),
        ),
      );
    } catch (e) {
      warn(failure(e));
    } finally {
      wait(false);
    }
  }
  function transition() {
    if (!c) return;
    const prev = p.clips
      .filter((a) => a !== c && a.start < c.start)
      .sort((a, b) => b.start - a.start)[0];
    if (!prev || prev.track >= 15) {
      warn("Select a clip following another clip on the timeline.");
      return;
    }
    const d = Math.min(0.5, c.duration / 2, prev.duration / 2);
    edit({
      clips: p.clips.map((a) =>
        a === c
          ? {
              ...c,
              start: prev.start + prev.duration - d,
              track: prev.track + 1,
              fadeIn: d,
            }
          : a,
      ),
    });
  }
  const tracks = [...new Set([0, 1, 2, ...p.clips.map((o) => o.track)])].sort(
    (a, b) => b - a,
  );
  const placement = (x: { start: number; duration: number }) => ({
    left: (x.start / span) * 100 + "%",
    width: (x.duration / span) * 100 + "%",
  });
  function number(
    key: string,
    value: number,
    change: (n: number) => void,
    step = 0.1,
  ) {
    return (
      <label key={key}>
        {key}
        <input
          type="number"
          step={step}
          value={Number(value.toFixed(3))}
          onChange={(e) => change(Number(e.target.value))}
        />
      </label>
    );
  }
  return (
    <>
      <header>
        {location.pathname === "/editor" && (
          <a
            className="studio-link"
            href="/"
            aria-label="Return to Genie Studio"
          >
            &#8592; Studio
          </a>
        )}
        <strong>
          <Clapperboard /> Genie Cut
        </strong>
        <button
          disabled={!past.length}
          aria-label="Undo"
          onClick={() => {
            redo([p, ...future]);
            set(past.at(-1)!);
            undo(past.slice(0, -1));
          }}
        >
          <Undo2 />
        </button>
        <button
          disabled={!future.length}
          aria-label="Redo"
          onClick={() => {
            undo([...past, p]);
            set(future[0]!);
            redo(future.slice(1));
          }}
        >
          <Redo2 />
        </button>
        <small>Timeline autosaved</small>
        <button
          className="go"
          disabled={busy || !duration || !approved}
          onClick={render}
        >
          <Download />
          {busy ? "Checking export…" : "Export " + p.format.toUpperCase()}
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {output && (
        <section className="done">
          Export verified{" "}
          {output.files.map((f) => (
            <a key={f} href={"/file/" + output.id + "/" + f} download={f}>
              {f}
            </a>
          ))}
        </section>
      )}
      <main>
        <aside>
          <h3>Media bin</h3>
          <label className="auth">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => approve(e.target.checked)}
            />
            I authorize this project and media for local editing and export.
          </label>
          <label className="load">
            <Upload />
            Import media
            <input
              aria-label="Import media"
              type="file"
              multiple
              disabled={!approved || busy}
              accept="video/*,audio/*,image/png,image/jpeg"
              onChange={(e) => void add(Array.from(e.target.files ?? []))}
            />
          </label>
          {media.map((m, index) => (
            <button
              className="asset"
              key={index}
              onClick={() => {
                try {
                  insert(m, index);
                } catch (e) {
                  warn(failure(e));
                }
              }}
            >
              {m.audio ? <Music2 /> : <Film />}
              <span>{m.file.name}</span>
              <Plus />
            </button>
          ))}
          <h3>Project</h3>
          <label className="load">
            Open timeline
            <input
              aria-label="Open timeline"
              disabled={!approved}
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  edit(
                    Timeline.parse(
                      JSON.parse(await e.target.files![0]!.text()),
                    ),
                  );
                } catch (e) {
                  warn(failure(e));
                }
              }}
            />
          </label>
          <button
            onClick={() => {
              edit(empty());
              seek(0);
            }}
          >
            Clear timeline
          </button>
          <small>
            Import original files in the same order to relink saved clips.
          </small>
        </aside>
        <article>
          <div
            className="screen"
            style={{
              aspectRatio: p.width + "/" + p.height,
              maxWidth: (48 * p.width) / p.height + "vh",
            }}
          >
            {p.clips.map((a, k) =>
              media[a.asset] &&
              time >= a.start &&
              time < a.start + a.duration ? (
                <Layer
                  key={k}
                  source={media[a.asset]!}
                  c={a}
                  time={time}
                  playing={playing}
                  p={p}
                />
              ) : null,
            )}
            {p.titles.map((t, k) =>
              time >= t.start && time < t.start + t.duration ? (
                <b
                  key={k}
                  style={{
                    left: 50 + (100 * t.x) / p.width + "%",
                    top: (t.caption ? 92 : 50) + (100 * t.y) / p.height + "%",
                    fontSize: (100 * t.size) / p.width + "cqw",
                    color: t.color,
                    background: t.caption ? "#000a" : "",
                  }}
                >
                  {t.text}
                </b>
              ) : null,
            )}
            {!duration && <small>Import media or add a title to begin</small>}
          </div>
          <div className="controls">
            <button
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => {
                if (time >= duration) seek(0);
                play(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            {fmt(time)} / {fmt(duration)}
            <input
              aria-label="Playhead"
              type="range"
              min={0}
              max={span}
              step={0.01}
              value={time}
              onChange={(e) => {
                play(false);
                seek(+e.target.value);
              }}
            />
          </div>
          {output && (
            <video
              className="proxy"
              controls
              src={"/file/" + output.id + "/proxy.mp4"}
            />
          )}
        </article>
        <aside>
          <h3>Export settings</h3>
          <div className="grid">
            {(["width", "height", "fps", "bitrate"] as const).map((k) =>
              number(
                k,
                p[k],
                (value) => edit({ [k]: value }),
                k === "fps" ? 1 : 2,
              ),
            )}
          </div>
          <label>
            Format
            <select
              value={p.format}
              onChange={(e) =>
                edit({ format: e.target.value as Timeline["format"] })
              }
            >
              <option>mp4</option>
              <option>webm</option>
            </select>
          </label>
          {c && (
            <>
              <h3>Clip {i + 1}</h3>
              <div className="grid">
                {(
                  [
                    "track",
                    "start",
                    "in",
                    "duration",
                    "crop",
                    "scale",
                    "opacity",
                    "brightness",
                    "saturation",
                    "fadeIn",
                    "fadeOut",
                    "volume",
                    "x",
                    "y",
                  ] as const
                ).map((k) =>
                  number(
                    k,
                    c[k],
                    (v) => clip({ [k]: v }),
                    ["track", "x", "y"].includes(k) ? 1 : 0.1,
                  ),
                )}
              </div>
              <label>
                Audio only
                <input
                  type="checkbox"
                  checked={c.audioOnly}
                  onChange={(e) => clip({ audioOnly: e.target.checked })}
                />
              </label>
              <button
                onClick={() =>
                  clip({
                    keyframes: [
                      ...c.keyframes,
                      {
                        at: Math.min(
                          c.duration,
                          Math.max(0.01, time - c.start),
                        ),
                        x: c.x,
                        y: c.y,
                      },
                    ].sort((a, b) => a.at - b.at),
                  })
                }
              >
                <Diamond />
                Position key
              </button>
              {c.keyframes.map((f, k) => (
                <div key={k} className="grid">
                  {(["at", "x", "y"] as const).map((n) =>
                    number(n, f[n], (v) =>
                      clip({
                        keyframes: c.keyframes.toSpliced(k, 1, {
                          ...f,
                          [n]: v,
                        }),
                      }),
                    ),
                  )}
                  <button
                    onClick={() =>
                      clip({ keyframes: c.keyframes.toSpliced(k, 1) })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          )}
        </aside>
      </main>
      <footer>
        <div className="controls">
          <strong>Timeline</strong>
          <button disabled={!c} onClick={split}>
            <Scissors />
            Split
          </button>
          <button disabled={!c} onClick={transition}>
            Dissolve
          </button>
          <button onClick={() => title(false)}>
            <Type />
            Title
          </button>
          <button onClick={() => title(true)}>
            <Captions />
            Caption
          </button>
          <button
            disabled={!c}
            aria-label="Delete clip"
            onClick={() => {
              edit({ clips: p.clips.toSpliced(i, 1) });
              select(0);
            }}
          >
            <Trash2 />
          </button>
        </div>
        <div className="tracks">
          {tracks.map((track) => (
            <div className="track" key={track}>
              <span>T{track + 1}</span>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const index = p.clips.indexOf(c!);
                  if (
                    index < 0 ||
                    e.dataTransfer.getData("text/plain") !== "clip-" + index
                  )
                    return;
                  const box = e.currentTarget.getBoundingClientRect();
                  clip({
                    track,
                    start: Math.max(
                      0,
                      ((e.clientX - box.left) / box.width) * span,
                    ),
                  });
                }}
              >
                {p.clips.map((a, k) =>
                  a.track === track ? (
                    <button
                      draggable
                      onDragStart={(e) => {
                        select(k);
                        e.dataTransfer.setData("text/plain", "clip-" + k);
                      }}
                      style={placement(a)}
                      key={k}
                      className={
                        (i === k ? "sel " : "") + (a.audioOnly ? "audio" : "")
                      }
                      onClick={() => {
                        select(k);
                        seek(a.start);
                        play(false);
                      }}
                    >
                      {media[a.asset]?.file.name ?? "Relink " + a.asset}
                    </button>
                  ) : null,
                )}
                <i style={{ left: (time / span) * 100 + "%" }} />
              </div>
            </div>
          ))}
        </div>
        {p.titles.map((t, k) => {
          function patch(v: Partial<typeof t>) {
            edit({ titles: p.titles.toSpliced(k, 1, { ...t, ...v }) });
          }
          return (
            <div className="controls" key={k}>
              <input
                aria-label={t.caption ? "Caption text" : "Title text"}
                value={t.text}
                onChange={(e) => patch({ text: e.target.value })}
              />
              <input
                aria-label="Text color"
                type="color"
                value={t.color}
                onChange={(e) => patch({ color: e.target.value })}
              />
              {(["start", "duration", "size", "x", "y"] as const).map((n) =>
                number(n, t[n], (v) => patch({ [n]: v })),
              )}
              <button
                aria-label="Delete title"
                onClick={() => edit({ titles: p.titles.toSpliced(k, 1) })}
              >
                <Trash2 />
              </button>
            </div>
          );
        })}
      </footer>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
login()
  .then(() => root.render(<Editor />))
  .catch((e) => root.render(failure(e)));
