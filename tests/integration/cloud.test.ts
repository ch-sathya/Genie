import "../isolated.js";
import { it, expect, vi, afterEach } from "vitest";
import { createServer, request } from "node:http";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { deployment, sessions } from "../../src/studio/deployment.js";
import { studio } from "../../src/studio/server.js";

const secret = randomBytes(32).toString("hex"),
  origin = "https://genie.example",
  base = {
    GENIE_DEPLOYMENT: "cloud",
    HOST: "0.0.0.0",
    RENDER_EXTERNAL_URL: origin,
    GENIE_AUTH_SECRET: secret,
  };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("uses local defaults, overrides and fails closed for public settings", () => {
  expect(
    deployment(undefined, {
      ...base,
      GENIE_PROVIDER: "openai",
      GENIE_MODEL: "demo",
    }).target,
  ).toBeUndefined();
  expect(deployment(undefined, {})).toMatchObject({
    cloud: false,
    port: 4317,
    host: "127.0.0.1",
  });
  expect(deployment(undefined, { ...base, PORT: "10000" })).toMatchObject({
    cloud: true,
    port: 10000,
    origin,
  });
  expect(
    deployment(4318, {
      ...base,
      PORT: "10000",
      PUBLIC_URL: "https://custom.example/",
    }),
  ).toMatchObject({ port: 4318, authority: "custom.example" });
  for (const env of [
    { HOST: "0.0.0.0" },
    { ...base, GENIE_AUTH_SECRET: "short" },
    { ...base, PORT: "-1" },
    { ...base, PORT: "65536" },
    {
      ...base,
      GENIE_PROVIDER: "ollama",
      GENIE_MODEL: "demo",
      GENIE_API_KEY: "test",
    },
    ...[
      "http://genie.example",
      "https://a:b@genie.example",
      "https://x/y",
      "https://x?foo",
      "https://x#ignored",
      "*",
    ].map((PUBLIC_URL) => ({ ...base, PUBLIC_URL })),
  ])
    expect(() => deployment(undefined, env)).toThrow();
});
it("limits login attempts, rotates sessions and expires idle and long-lived tokens", () => {
  const a = sessions(secret);
  const t = a.login("Bearer " + secret, 0).token!;
  expect(a.login("Bearer " + secret, 0).token).not.toBe(t);
  expect(a.valid(t, 1800000)).toBe(false);
  const u = a.login("Bearer " + secret, 0).token!;
  for (let i = 1; i < 48; i++) expect(a.valid(u, i * 900000)).toBe(true);
  expect(a.valid(u, 43200000)).toBe(false);
  for (let i = 0; i < 8; i++) expect(a.login("wrong", 0).status).toBe(401);
  expect(a.login("Bearer " + secret, 1).status).toBe(429);
  expect(a.login("Bearer " + secret, 60001).status).toBe(200);
});
async function start(provider = false) {
  for (const [k, v] of Object.entries({
    ...base,
    HOST: "127.0.0.1",
    PUBLIC_URL: origin,
    GENIE_DATA_DIR: undefined,
    GENIE_PROVIDER: provider ? "openai" : undefined,
    GENIE_MODEL: "demo",
    GENIE_API_KEY: "private-api-value",
    GENIE_ENDPOINT: "https://llm.example/v1/chat/completions",
  }))
    vi.stubEnv(k, v);
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const addr = probe.address();
  if (!addr || typeof addr === "string") throw Error();
  const port = addr.port;
  await new Promise<void>((r) => probe.close(() => r()));
  const stop = new AbortController();
  expect(await studio(port, stop.signal)).toBe(origin + "/");
  function call(
    path: string,
    post = false,
    headers: Record<string, string> = {},
    body = "",
  ) {
    return new Promise<{ status: number; body: string; cookie: string }>(
      (resolve, reject) => {
        const r = request(
          {
            hostname: "127.0.0.1",
            port,
            method: post ? "POST" : "GET",
            path,
            headers: {
              Host: "genie.example",
              ...(post
                ? {
                    Origin: origin,
                    "X-Genie": "1",
                    "Content-Type": "application/json",
                  }
                : {}),
              ...headers,
            },
          },
          (res) => {
            let data = "";
            res.on("data", (chunk) => (data += chunk));
            res.on("end", () =>
              resolve({
                status: res.statusCode!,
                body: data,
                cookie: res.headers["set-cookie"]?.[0] ?? "",
              }),
            );
          },
        );
        r.on("error", reject);
        r.end(body);
      },
    );
  }
  return { stop, call };
}
it("keeps cloud tools private even for an authenticated browser", async () => {
  const { call, stop } = await start();
  try {
    expect(await call("/healthz")).toEqual({
      status: 200,
      body: '{"status":"ok"}',
      cookie: "",
    });
    for (const url of ["/", "/studio.js", "/studio.css", "/lamp.svg"])
      expect((await call(url)).body).not.toContain(secret);
    for (const path of ["/home", "/health", "/file/x", "/conversations"])
      expect((await call(path)).status).toBe(401);
    expect(
      (
        await call("/healthz", false, {
          Host: "wrong",
          "X-Forwarded-Host": "genie.example",
        })
      ).status,
    ).toBe(403);
    const auth = { Authorization: "Bearer " + secret };
    for (const Origin of [
      "",
      "null",
      "https://genie.example.attacker.invalid",
      "http://genie.example",
    ])
      expect((await call("/login", true, { ...auth, Origin })).status).toBe(
        403,
      );
    expect(
      (await call("/login", true, { ...auth, "X-Genie": "" })).status,
    ).toBe(403);
    expect((await call("/login", true)).status).toBe(401);
    const { cookie } = await call("/login", true, auth);
    expect(cookie).toMatch(
      /^__Host-genie=[a-f0-9]{64}; HttpOnly; SameSite=Strict; Path=\/; Secure$/,
    );
    const h = { Cookie: cookie.split(";")[0]! };
    expect(JSON.parse((await call("/home", false, h)).body)).toMatchObject({
      cloud: true,
      ready: false,
    });
    for (const path of [
      "/health",
      "/history",
      "/lab/status",
      "/editor",
      "/runs",
      "/file/x",
      "/play/x",
    ])
      expect((await call(path, false, h)).status).toBe(403);
    for (const path of [
      "/wish",
      "/lab",
      "/investigate",
      "/render",
      "/resume",
      "/cancel",
      "/history/delete",
    ])
      expect((await call(path, true, h, "{}")).status).toBe(403);
    expect(
      (
        await call("/chat", true, {
          ...h,
          "Content-Type": "multipart/form-data",
        })
      ).status,
    ).toBe(415);
    expect((await call("/chat", true, h, "x".repeat(131073))).status).toBe(413);
    expect((await call("/chat", true, h, '{"text":"test"}')).status).toBe(400);
    const edit = (data: unknown) =>
      call("/conversations", true, h, JSON.stringify(data));
    const row = JSON.parse(
      (await edit({ action: "append", question: "hello", answer: "world" }))
        .body,
    )[0];
    expect(
      JSON.parse(
        (await edit({ action: "rename", id: row.id, title: "test" })).body,
      )[0].title,
    ).toBe("test");
    expect(
      JSON.parse(
        (
          await edit({
            action: "delete",
            id: row.id,
            message: row.messages[0].id,
          })
        ).body,
      )[0].messages,
    ).toHaveLength(1);
    expect((await edit({ action: "delete", id: row.id })).body).toBe("[]");
    expect((await edit({ action: "clear", confirmed: true })).body).toBe("[]");
    expect((await call("/logout", true, h)).cookie).toContain("Max-Age=0");
    expect((await call("/home", false, h)).status).toBe(401);
  } finally {
    stop.abort();
  }
});
it("uses the configured external model with no GGUF or leaked API credentials", async () => {
  const { call, stop } = await start(true);
  try {
    const { cookie } = await call("/login", true, {
      Authorization: "Bearer " + secret,
    });
    const h = { Cookie: cookie.split(";")[0]! };
    const home = (await call("/home", false, h)).body;
    expect(JSON.parse(home).ready).toBe(true);
    expect(home).not.toContain("private-api-value");
    const provider = vi.fn(async () =>
      Response.json({
        choices: [
          { message: { content: JSON.stringify({ answer: "hello" }) } },
        ],
      }),
    );
    vi.stubGlobal("fetch", provider);
    const answer = await call("/chat", true, h, JSON.stringify({ text: "hi" }));
    expect(JSON.parse(answer.body).answer).toBe("hello");
    expect(provider).toHaveBeenCalledWith(
      "https://llm.example/v1/chat/completions",
      expect.objectContaining({ redirect: "error" }),
    );
  } finally {
    stop.abort();
  }
});
