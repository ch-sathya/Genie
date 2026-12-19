import { useEffect, useState } from "react";
import {
  LogOut,
  Plus,
  Trash2,
  Pencil,
  ShieldCheck,
  MessageCircle,
} from "lucide-react";
import { api, failure } from "./client.js";
import type { Thread } from "../src/studio/history.js";
import "./chat.css";
type CloudHome = {
  cloud: true;
  ready: boolean;
  model?: string;
  provider?: string;
  persistent: boolean;
};
export function Login() {
  const [error, warn] = useState(""),
    [pending, wait] = useState(false);
  return (
    <div className="portal">
      <form
        className="gate"
        onSubmit={async (e) => {
          e.preventDefault();
          const field = e.currentTarget.elements.namedItem(
            "secret",
          ) as HTMLInputElement;
          const secret = field.value;
          field.value = "";
          wait(true);
          try {
            const r = await fetch("/login", {
              method: "POST",
              headers: { "X-Genie": "1", Authorization: "Bearer " + secret },
            });
            if (r.ok) {
              location.replace("/");
              return;
            }
            warn(
              r.status === 429
                ? "Too many attempts. Wait one minute."
                : "Check the Studio secret and try again.",
            );
          } catch {
            warn("Unable to reach Studio.");
          } finally {
            wait(false);
          }
        }}
      >
        <img width="84" alt="" src="/lamp.svg" />
        <h1>Genie Studio</h1>
        <p>Sign in to your private workspace.</p>
        <label>
          Studio secret
          <input
            autoFocus
            autoComplete="current-password"
            name="secret"
            type="password"
            maxLength={256}
            required
          />
        </label>
        <button className="primary" disabled={pending}>
          Sign in
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </div>
  );
}
export function CloudStudio({ home }: { home: CloudHome }) {
  return (
    <div className="portal">
      <div className="cloudWrap">
        <div className="cloudBar">
          <img src="/lamp.svg" alt="" width="40" />
          Genie <small>Private Studio</small>
          <button
            onClick={async () => {
              try {
                await api("/logout", {});
                location.replace("/");
              } catch {
                alert("Sign-out failed. Check your connection and try again.");
              }
            }}
          >
            <LogOut />
            Sign out
          </button>
        </div>
        <div className="bench">
          <h1>AI assistant</h1>
          <Chat cloud={home} endpoint={home.provider} />
        </div>
      </div>
    </div>
  );
}
export function Mascot() {
  return (
    <svg className="mascot" viewBox="0 0 108 84" aria-hidden="true">
      <path
        fill="#9072ef"
        d="M10 31Q37 -7 61 12C97 18 96 57 60 66Q37 72 55 82C11 77 42 54 22 44Z"
      />
      <path fill="#c6bbff" d="M18 35Q28 5 60 10Q85 16 90 39Q60 20 18 35" />
      <path fill="#241c40" d="M31 35Q52 26 78 37C76 65 34 67 31 35" />
      <path
        stroke="#92fbdf"
        strokeWidth="5"
        strokeLinecap="round"
        d="M45 41v5m18-5v5"
      />
      <path
        fill="#ffce75"
        d="m54 16 6 8-6 9-6-9ZM93 7l3 8 9 3-9 3-3 8-3-8-8-3 8-3Z"
      />
    </svg>
  );
}
export function Chat({
  cloud,
  endpoint,
}: {
  cloud?: CloudHome;
  endpoint?: string;
}) {
  const [threads, list] = useState<Thread[]>([]),
    [selected, select] = useState(""),
    [term, filter] = useState(""),
    [text, set] = useState(""),
    [pending, wait] = useState(false),
    [error, warn] = useState(""),
    [temp, setTemp] = useState<Thread["messages"]>([]),
    [temporary, toggle] = useState(false);
  const current = threads.find((t) => t.id === selected),
    messages = temporary ? temp : (current?.messages ?? []);
  useEffect(() => {
    let mounted = true;
    api<Thread[]>("/conversations")
      .then((t) => {
        if (mounted) list(t);
      })
      .catch((e) => warn(failure(e)));
    return () => {
      mounted = false;
    };
  }, []);
  function start(id = "", privateChat = false) {
    toggle(privateChat);
    setTemp([]);
    select(id);
    set("");
    warn("");
  }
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
  async function change(data: unknown) {
    const rows = await api<Thread[]>("/conversations", data);
    list(rows);
    return rows;
  }
  async function send(plan: boolean) {
    const history = messages
      .flatMap((m, i) =>
        m.role === "assistant" && messages[i - 1]?.role === "user"
          ? [{ question: messages[i - 1]!.text, answer: m.text }]
          : [],
      )
      .slice(-4);
    const question = text.trim();
    const { answer } = await api<{ answer: string }>("/chat", {
      text: question,
      history,
      plan,
    });
    if (temporary)
      setTemp([
        ...temp,
        { role: "user", id: crypto.randomUUID(), text: question },
        { role: "assistant", id: crypto.randomUUID(), text: answer },
      ]);
    else {
      try {
        const rows = await change({
          action: "append",
          id: current?.id,
          question,
          answer,
        });
        select(rows[0]!.id);
        filter("");
      } catch {
        toggle(true);
        setTemp([
          ...messages,
          { role: "user", id: crypto.randomUUID(), text: question },
          { role: "assistant", id: crypto.randomUUID(), text: answer },
        ]);
        warn("Could not save this exchange. It is available temporarily.");
      }
    }
    set("");
  }
  return (
    <fieldset className="talk" disabled={pending}>
      <div className="actions">
        <button onClick={() => start()}>
          <Plus />
          New chat
        </button>
        <button aria-pressed={temporary} onClick={() => start("", !temporary)}>
          <ShieldCheck />
          {temporary ? "Leave temporary chat" : "Temporary chat"}
        </button>
        {threads.length > 0 && (
          <button
            onClick={() => {
              if (confirm("Permanently delete all saved chats?"))
                void act(async () => {
                  await change({ action: "clear", confirmed: true });
                  start();
                });
            }}
          >
            Delete all chats
          </button>
        )}
      </div>
      {threads.length > 0 && (
        <div className="shelf">
          <input
            aria-label="Search chats"
            type="search"
            placeholder="Search chats"
            value={term}
            onChange={(e) => filter(e.target.value)}
          />
          {threads
            .filter((t) =>
              [t.title, ...t.messages.map((m) => m.text)].some((s) =>
                s.toLowerCase().includes(term.toLowerCase()),
              ),
            )
            .map((t) => (
              <div key={t.id} className="threadRow">
                <button
                  aria-current={t.id === selected ? "page" : undefined}
                  onClick={() => start(t.id)}
                >
                  <MessageCircle />
                  <span>{t.title}</span>
                </button>
                <button
                  aria-label={"Rename " + t.title}
                  onClick={() => {
                    const title = prompt("Conversation name", t.title)?.trim();
                    if (title)
                      void act(async () => {
                        await change({
                          action: "rename",
                          id: t.id,
                          title: title.slice(0, 100),
                        });
                      });
                  }}
                >
                  <Pencil />
                </button>
                <button
                  aria-label={"Delete " + t.title}
                  onClick={() => {
                    if (confirm("Delete this conversation permanently?"))
                      void act(async () => {
                        await change({ action: "delete", id: t.id });
                        if (current === t) start();
                      });
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
        </div>
      )}
      {!messages.length && (
        <div className="intro">
          <Mascot />
          <div>
            <strong>
              {temporary ? "Temporary chat" : "What would you like to build?"}
            </strong>
            <p>
              {cloud && !cloud.ready
                ? "Configure GENIE_PROVIDER, GENIE_MODEL and GENIE_API_KEY on Render to enable chat."
                : endpoint
                  ? "Messages go to " +
                    endpoint +
                    (cloud?.model ? " / " + cloud.model : "") +
                    "."
                  : "Local inference. Check availability in Model manager."}
            </p>
          </div>
        </div>
      )}
      <small>
        {temporary
          ? "This chat disappears when you switch conversations or leave."
          : cloud && !cloud.persistent
            ? "Saved on ephemeral storage. A restart may erase chats."
            : "Saved in this workspace."}{" "}
        Up to four prior exchanges are included.
      </small>
      {messages.map((m) => (
        <article key={m.id} className={m.role}>
          <button
            aria-label={"Delete message from " + m.role}
            onClick={() => {
              if (!confirm("Delete this message?")) return;
              if (temporary) setTemp(temp.filter((x) => x !== m));
              else
                void act(async () => {
                  await change({
                    action: "delete",
                    id: selected,
                    message: m.id,
                  });
                });
            }}
          >
            <Trash2 />
          </button>
          <strong>{m.role === "user" ? "You" : "Genie"}</strong>
          <p>{m.text}</p>
        </article>
      ))}
      <textarea
        aria-label="Message"
        placeholder="Ask Genie..."
        value={text}
        onChange={(e) => set(e.target.value)}
        maxLength={6000}
      />
      <div className="actions">
        <button
          className="primary"
          disabled={!text.trim() || cloud?.ready === false}
          onClick={() => act(() => send(false))}
        >
          Send
        </button>
        <button
          disabled={!text.trim() || cloud?.ready === false}
          onClick={() => act(() => send(true))}
        >
          Draft plan
        </button>
        <button onClick={() => set("")}>Clear</button>
      </div>
      {pending && <p role="status">Working...</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
