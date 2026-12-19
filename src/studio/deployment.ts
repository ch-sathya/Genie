import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { ensure } from "../domain/fs.js";
import { endpoint } from "../inference/endpoint.js";

export function deployment(
  port?: number,
  env: NodeJS.ProcessEnv = process.env,
) {
  const host = env.HOST ?? "127.0.0.1";
  ensure(
    host === "127.0.0.1" || host === "0.0.0.0",
    "HOST must be 127.0.0.1 or 0.0.0.0",
  );
  ensure(
    !env.GENIE_DEPLOYMENT || ["local", "cloud"].includes(env.GENIE_DEPLOYMENT),
    "Invalid deployment mode",
  );
  const cloud =
    host === "0.0.0.0" ||
    env.GENIE_DEPLOYMENT === "cloud" ||
    env.RENDER === "true" ||
    !!env.RENDER_EXTERNAL_URL ||
    !!env.PUBLIC_URL;
  const raw = env.PORT ?? "4317";
  ensure(port !== undefined || /^\d+$/.test(raw), "Invalid PORT");
  const bind = port ?? Number(raw);
  ensure(
    Number.isInteger(bind) && bind < 65536 && (bind > 0 || port === 0),
    "Invalid port",
  );
  if (!cloud) return { cloud: false as const, host, port: bind };
  const rawUrl = env.PUBLIC_URL ?? env.RENDER_EXTERNAL_URL ?? "";
  const url = URL.parse(rawUrl);
  ensure(
    url &&
      /^https:\/\/[^/?#\\@\s]+\/?$/.test(rawUrl) &&
      !url.hostname.includes("*") &&
      url.protocol === "https:" &&
      url.pathname === "/" &&
      !url.username &&
      !url.password &&
      url.hostname !== "0.0.0.0",
    "Configure a public HTTPS origin",
  );
  const secret = env.GENIE_AUTH_SECRET;
  ensure(
    secret && /^[\x21-\x7e]{32,256}$/.test(secret),
    "Configure a random GENIE_AUTH_SECRET (32-256 characters)",
  );
  const target = env.GENIE_API_KEY?.trim() ? endpoint(env) : undefined;
  if (target) {
    ensure(
      !target.loopback && target.url.startsWith("https://"),
      "Cloud inference requires an external HTTPS endpoint",
    );
  }
  return {
    cloud: true as const,
    host,
    port: bind,
    origin: url.origin,
    authority: url.host,
    secret,
    target,
  };
}
export type Deployment = ReturnType<typeof deployment>;
const digest = (s: string) => createHash("sha256").update(s).digest();
export function sessions(secret: string, cloud = true) {
  const expected = digest("Bearer " + secret);
  const tokens = new Map<string, { issued: number; last: number }>();
  let failures: number[] = [];
  return {
    login(header: string, now = Date.now()) {
      failures = failures.filter((t) => now - t < 60000);
      if (cloud && failures.length >= 8) return { status: 429 };
      if (!timingSafeEqual(expected, digest(header))) {
        if (cloud) failures.push(now);
        return { status: 401 };
      }
      const token = randomBytes(32).toString("hex");
      if (tokens.size >= 8) tokens.delete(tokens.keys().next().value!);
      tokens.set(token, { issued: now, last: now });
      return { status: 200, token };
    },
    valid(token: string, now = Date.now()) {
      const entry = tokens.get(token);
      if (
        !entry ||
        (cloud &&
          (now - entry.last >= 1800000 || now - entry.issued >= 43200000))
      ) {
        tokens.delete(token);
        return false;
      }
      entry.last = now;
      return true;
    },
    revoke(token: string) {
      tokens.delete(token);
    },
  };
}
