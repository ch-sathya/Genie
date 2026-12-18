import { randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname } from "node:path";
import { ensure } from "../domain/fs.js";
import { z } from "zod";
export type Attachment = { name: string; bytes: Buffer };
export function download(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  name: string,
) {
  const types: Record<string, string> = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".glb": "model/gltf-binary",
  };
  const size = statSync(path).size,
    type = types[extname(name)];
  const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  const start = Number(match?.[1] || 0),
    end = Math.min(size - 1, Number(match?.[2] || size - 1));
  ensure(start <= end, "Invalid range");
  res.setHeader(
    "Content-Disposition",
    (type ? "inline" : "attachment") +
      '; filename="' +
      name.replace(/[^a-zA-Z0-9_.-]/g, "-") +
      '"',
  );
  res.setHeader("Content-Type", type ?? "application/octet-stream");
  res.setHeader("Content-Length", end - start + 1);
  res.setHeader("Accept-Ranges", "bytes");
  if (match) {
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  createReadStream(path, { start, end })
    .on("error", () => res.destroy())
    .pipe(res);
}
export function listen(
  port: number,
  signal: AbortSignal,
  ui: (path: string) => { mime: string; data: Buffer } | undefined,
  handle: (
    path: string,
    input: unknown,
    files: Attachment[],
    req: IncomingMessage,
    res: ServerResponse,
  ) => Promise<unknown>,
) {
  const key = randomBytes(32).toString("hex"),
    session = randomBytes(32).toString("hex");
  let host = "",
    busy = false;
  const server = createServer(
    { requestTimeout: 120000, headersTimeout: 10000 },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Content-Type", "application/json");
      let claimed = false;
      try {
        const path = req.url ?? "";
        ensure(
          req.headers.host === host &&
            (!req.headers.origin || req.headers.origin === "http://" + host),
          "Invalid origin",
        );
        const post = req.method === "POST";
        ensure(
          post
            ? req.headers.origin === "http://" + host &&
                req.headers["x-genie"] === "1"
            : req.method === "GET",
          "Local requests only",
        );
        if (!post) {
          const page = ui(path);
          if (page) {
            res.setHeader("Content-Type", page.mime);
            res.end(page.data);
            return;
          }
        }
        if (
          post &&
          path === "/login" &&
          req.headers.authorization === "Bearer " + key
        ) {
          res.setHeader(
            "Set-Cookie",
            "genie" +
              port +
              "=" +
              session +
              "; HttpOnly; SameSite=Strict; Path=/",
          );
          res.end("{}");
          return;
        }
        if (
          !req.headers.cookie
            ?.split("; ")
            .includes("genie" + port + "=" + session)
        ) {
          res.statusCode = 401;
          res.end('{"error":"Open the private link printed by Genie"}');
          return;
        }
        let data: unknown;
        const files: Attachment[] = [];
        if (post) {
          ensure(!busy, "Another upload is pending");
          busy = claimed = true;
          const chunks: Buffer[] = [];
          let bytes = 0;
          for await (const chunk of req) {
            bytes += chunk.length;
            ensure(bytes <= 130 * 1024 * 1024, "Upload exceeds 130 MiB");
            chunks.push(chunk);
          }
          const body = Buffer.concat(chunks);
          if (req.headers["content-type"]?.startsWith("multipart/form-data")) {
            const form = await new Response(body, {
              headers: { "content-type": req.headers["content-type"] },
            }).formData();
            data = JSON.parse(String(form.get("data")));
            for (const file of form.getAll("file")) {
              ensure(
                typeof file !== "string" && files.length < 32,
                "Invalid upload",
              );
              files.push({
                name: file.name,
                bytes: Buffer.from(await file.arrayBuffer()),
              });
            }
          } else {
            ensure(body.length < 1000000, "Request too large");
            data = JSON.parse(body.toString());
          }
        }
        const value = await handle(path, data, files, req, res);
        if (value !== undefined) res.end(JSON.stringify(value));
      } catch (e) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            error:
              e instanceof z.ZodError
                ? e.issues[0]?.path.join(".") + " " + e.issues[0]?.message
                : e instanceof Error
                  ? e.message.slice(0, 400)
                  : "Invalid request",
          }),
        );
      } finally {
        if (claimed) busy = false;
      }
    },
  );
  signal.addEventListener(
    "abort",
    () => {
      server.close();
      server.closeAllConnections();
    },
    { once: true },
  );
  return new Promise<string>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string")
        return reject(Error("No local address"));
      host = "127.0.0.1:" + addr.port;
      resolve("http://" + host + "/#" + key);
    });
  });
}
export function shell(page: "studio" | "editor") {
  return Buffer.from(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Genie · ${page}</title><link rel="stylesheet" href="/${page}.css"></head><body><div id="root"></div><script src="/${page}.js" defer></script></body></html>`,
  );
}
