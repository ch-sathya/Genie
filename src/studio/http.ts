import { sessions, type Deployment } from "./deployment.js";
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
  config: Deployment,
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
  const { cloud, port } = config;
  const key = cloud ? "" : randomBytes(32).toString("hex");
  const auth = sessions(cloud ? config.secret : key, cloud);
  let host = "",
    origin = "",
    cookie = "",
    busy = false;
  const server = createServer(
    { requestTimeout: 120000, headersTimeout: 10000 },
    async (req, res) => {
      if (cloud) res.setHeader("Strict-Transport-Security", "max-age=31536000");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Content-Type", "application/json");
      let claimed = false;
      try {
        const path = req.url ?? "";
        const post = req.method === "POST";
        const deny = (status: number) => {
          res.statusCode = status;
          res.end(
            JSON.stringify({
              error:
                status === 401
                  ? "Sign in required"
                  : status === 429
                    ? "Too many attempts. Try again in a minute."
                    : "Request rejected",
            }),
          );
        };
        if (
          req.headersDistinct.host?.length !== 1 ||
          (req.headersDistinct.origin?.length ?? 0) > 1 ||
          req.headers.host !== host ||
          (req.headers.origin !== undefined && req.headers.origin !== origin)
        )
          return deny(403);
        if (
          post
            ? req.headers.origin !== origin || req.headers["x-genie"] !== "1"
            : req.method !== "GET"
        )
          return deny(403);
        if (!post && path === "/healthz") {
          res.end('{"status":"ok"}');
          return;
        }
        if (
          !post &&
          (!cloud ||
            ["/", "/studio.js", "/studio.css", "/lamp.svg"].includes(path))
        ) {
          const page = ui(path);
          if (page) {
            res.setHeader("Content-Type", page.mime);
            res.end(page.data);
            return;
          }
        }
        const flags =
          "; HttpOnly; SameSite=Strict; Path=/" + (cloud ? "; Secure" : "");
        if (post && path === "/login") {
          const result = auth.login(req.headers.authorization ?? "");
          if (!result.token) return deny(result.status);
          res.setHeader("Set-Cookie", cookie + "=" + result.token + flags);
          res.end("{}");
          return;
        }
        const token =
          req.headers.cookie
            ?.split(/;\s*/)
            .find((x) => x.startsWith(cookie + "="))
            ?.slice(cookie.length + 1) ?? "";
        if (!auth.valid(token)) return deny(401);
        if (post && path === "/logout") {
          auth.revoke(token);
          res.setHeader("Set-Cookie", cookie + "=; Max-Age=0" + flags);
          res.end("{}");
          return;
        }
        if (cloud) {
          if (
            !(post
              ? ["/chat", "/conversations"].includes(path)
              : ["/home", "/conversations"].includes(path))
          )
            return deny(403);
          if (
            post &&
            !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
              req.headers["content-type"] ?? "",
            )
          )
            return deny(415);
          if (Number(req.headers["content-length"] ?? 0) > 131072)
            return deny(413);
        }
        let data: unknown;
        const files: Attachment[] = [];
        if (post) {
          if (cloud && busy) return deny(409);
          ensure(!busy, "Another upload is pending");
          busy = claimed = true;
          const chunks: Buffer[] = [];
          let bytes = 0;
          for await (const chunk of req) {
            bytes += chunk.length;
            if (cloud && bytes > 131072) return deny(413);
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
            error: cloud
              ? "Request failed. Check the input or provider configuration."
              : e instanceof z.ZodError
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
  if (cloud) {
    server.maxConnections = 64;
    server.maxRequestsPerSocket = 100;
    server.setTimeout(100000);
  }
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
    server.listen(port, config.host, () => {
      const addr = server.address();
      if (!addr || typeof addr === "string")
        return reject(Error("No local address"));
      host = cloud ? config.authority : "127.0.0.1:" + addr.port;
      origin = cloud ? config.origin : "http://" + host;
      cookie = cloud ? "__Host-genie" : "genie" + addr.port;
      resolve(cloud ? origin + "/" : origin + "/#" + key);
    });
  });
}
export function shell(
  page: "studio" | "editor",
  cloud = false,
  portable = false,
) {
  return Buffer.from(
    `<!doctype html><html lang="en" data-cloud="${cloud}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${portable ? "data:," : "/lamp.svg"}"><title>Genie · ${page}</title><link rel="stylesheet" href="/${page}.css"></head><body><div id="root"></div><script src="/${page}.js" defer></script></body></html>`,
  );
}
