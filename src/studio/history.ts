import { randomUUID } from "node:crypto";
import {
  existsSync,
  rmdirSync,
  rmSync,
  mkdirSync,
  readdirSync,
  lstatSync,
} from "node:fs";
import { resolve, isAbsolute } from "node:path";
import { z } from "zod";
import {
  atomic,
  ensure,
  hash,
  local,
  privateFile,
  readBounded,
  safe,
} from "../domain/fs.js";
import { history, status } from "../wishes/index.js";
import { acquire } from "../checkpoints/index.js";
import { job } from "../wishes/approval.js";

const id = z.string().uuid();
const item = z.strictObject({
  id,
  role: z.enum(["user", "assistant"]),
  text: z.string().min(1).max(6000),
});
const title = z.string().trim().min(1).max(100);
const thread = z.strictObject({
  id,
  title,
  updated: z.number(),
  messages: z.array(item).max(200),
});
export type Thread = z.infer<typeof thread>;
const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("append"),
    id: id.optional(),
    question: item.shape.text,
    answer: item.shape.text,
  }),
  z.strictObject({ action: z.literal("rename"), id, title }),
  z.strictObject({ action: z.literal("delete"), id, message: id.optional() }),
  z.strictObject({ action: z.literal("clear"), confirmed: z.literal(true) }),
]);
const cap = 4 * 1024 * 1024;
export function conversations(cloud: boolean) {
  const path = cloud ? process.env.GENIE_DATA_DIR : undefined;
  if (path) ensure(isAbsolute(path), "GENIE_DATA_DIR must be absolute");
  const base = path
    ? resolve(path)
    : privateFile(cloud ? "cloud-chat" : "chat");
  function file() {
    if (existsSync(base))
      ensure(!lstatSync(base).isSymbolicLink(), "Unsafe storage");
    return safe(base, "conversations.json");
  }
  function read() {
    const f = file();
    return existsSync(f)
      ? z
          .array(thread)
          .max(100)
          .parse(JSON.parse(readBounded(f, cap).toString()))
      : [];
  }
  function modify(input: unknown) {
    const c = command.parse(input);
    mkdirSync(base, { recursive: true, mode: 0o700 });
    const unlock = acquire(safe(base, "chat.lock"));
    try {
      let list = read();
      if (c.action === "clear") list = [];
      else {
        const current = list.find((t) => t.id === c.id);
        if (c.action === "append") {
          ensure(!c.id || current, "Conversation no longer exists");
          const t = current ?? {
            id: randomUUID(),
            title: c.question.trim().slice(0, 80),
            updated: 0,
            messages: [] as Thread["messages"],
          };
          t.updated = Date.now();
          t.messages.push(
            { id: randomUUID(), role: "user", text: c.question },
            { id: randomUUID(), role: "assistant", text: c.answer },
          );
          list = [t, ...list.filter((x) => x !== current)];
        } else {
          ensure(current, "Conversation no longer exists");
          if (c.action === "rename") current.title = c.title;
          else if (c.message) {
            if (
              current.messages[0]?.id === c.message &&
              current.title === current.messages[0].text.trim().slice(0, 80)
            )
              current.title = "Untitled chat";
            current.messages = current.messages.filter(
              (m) => m.id !== c.message,
            );
            if (!current.messages.length)
              list = list.filter((t) => t !== current);
          } else list = list.filter((t) => t !== current);
        }
      }
      const raw = JSON.stringify(z.array(thread).max(100).parse(list));
      ensure(
        Buffer.byteLength(raw) <= cap,
        "Chat storage full. Delete older conversations.",
      );
      atomic(file(), raw);
      return list;
    } finally {
      unlock();
    }
  }
  return { read, modify };
}

export function removeWishes(input: unknown) {
  const c = z
    .strictObject({
      id: z.union([id, z.literal("all")]),
      confirmed: z.literal(true),
      exports: z.boolean().default(false),
    })
    .parse(input);
  const wishes = c.id === "all" ? history(Infinity) : [status(c.id)];
  const unlocks: (() => void)[] = [];
  try {
    const jobs = wishes.map((w) => {
      ensure(w.status !== "running", "Cancel active wishes before deleting");
      const dir = privateFile("wishes/" + w.id);
      ensure(job(w.id) === safe(dir, "state.json"), "Invalid wish");
      unlocks.push(acquire(job(w.id, "owner")));
      const fresh = status(w.id);
      ensure(fresh.status !== "running", "Wish is running");
      const uploads = local(".genie-requests/" + w.id),
        output = local("output/wish-" + w.id);
      const remove: string[] = [];
      if (c.exports && existsSync(output)) {
        const expected = new Set(fresh.artifacts.map((a) => a.name));
        for (const name of readdirSync(output)) {
          const path = safe(output, name);
          ensure(
            expected.has(name) &&
              lstatSync(path).isFile() &&
              hash(readBounded(path, 256 * 1024 * 1024)) ===
                fresh.artifacts.find((a) => a.name === name)?.sha256,
            "Export changed. Keep files and remove history only.",
          );
          remove.push(path);
        }
      }
      return { dir, uploads, output, remove, w: fresh };
    });
    for (const { dir, uploads, output, remove, w } of jobs) {
      for (const f of remove) rmSync(f);
      if (c.exports && existsSync(output) && !readdirSync(output).length)
        rmdirSync(output);
      if (!w.run) {
        rmSync(uploads, { recursive: true, force: true });
        rmSync(
          privateFile(
            "approvals/" +
              hash(".genie-requests/" + w.id + "/manifest.json") +
              ".json",
          ),
          { force: true },
        );
      }
      rmSync(dir, { recursive: true });
    }
    return {
      deleted: jobs.length,
      retainedRuns: jobs.filter((j) => j.w.run).length,
    };
  } finally {
    for (const release of unlocks)
      try {
        release();
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
  }
}
