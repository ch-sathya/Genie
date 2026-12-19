import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, renameSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { local, ensure, atomic, hash, save, json, safe } from "../domain/fs.js";
import { Timeline } from "../media/types.js";
import { render } from "../media/index.js";
import { listen, download, shell } from "./http.js";
import { z } from "zod";
const signal = new AbortController();
for (const ev of ["SIGINT", "SIGTERM"]) process.once(ev, () => signal.abort());
const base = new URL(".", import.meta.url);
const url = await listen(
  { port: 4318, host: "127.0.0.1", cloud: false },
  signal.signal,
  (path) => {
    if (path === "/")
      return { mime: "text/html", data: shell("editor", false, true) };
    if (path === "/editor.js" || path === "/editor.css")
      return {
        mime: path.endsWith("js") ? "text/javascript" : "text/css",
        data: readFileSync(new URL(path.slice(1), base)),
      };
  },
  async (path, data, files, req, res) => {
    const match = /^\/file\/([a-f0-9-]{36})\/([\w.-]+)$/.exec(path);
    if (match && req.method === "GET") {
      const dir = local("renders/" + match[1]),
        file = match[2]!;
      ensure(
        json<string[]>(join(dir, "files.json")).includes(file),
        "Unknown artifact",
      );
      download(req, res, safe(dir, file), file);
      return;
    }
    ensure(path === "/render", "Unknown command");
    const { recipe } = z
      .strictObject({ approved: z.literal(true), recipe: Timeline })
      .parse(data);
    const id = randomUUID(),
      work = local(".jobs/" + id),
      out = local("renders/" + id);
    mkdirSync(work, { mode: 0o700, recursive: true });
    try {
      const manifest = files.map(({ name, bytes }, i) => {
        const ext = extname(name).toLowerCase();
        ensure(
          /^\.(mp4|mov|webm|mp3|wav|jpg|jpeg|png|ogg|flac|m4a|mkv)$/.test(ext),
          "Unsupported file",
        );
        const file = i + ext;
        atomic(join(work, file), bytes);
        return { file, sha256: hash(bytes) };
      });
      save(join(work, "approval.json"), { manifest, recipe, approved: true });
      const { delivery, checks } = await render(
        work,
        recipe,
        manifest.map((m) => m.file),
        signal.signal,
      );
      mkdirSync(join(work, "done"));
      for (const file of [...delivery, "approval.json"])
        renameSync(safe(work, file), safe(join(work, "done"), file));
      save(join(work, "done/files.json"), delivery);
      mkdirSync(local("renders"), { recursive: true });
      renameSync(join(work, "done"), out);
      return { id, files: delivery, checks };
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  },
);
console.log(url);
export { url, signal };
