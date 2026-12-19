// Render-like HTTPS origin in Edge with a loopback-only test transport.
import { chromium } from "@playwright/test";
import { request, createServer } from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdirSync, mkdtempSync, copyFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const host = "genie.example",
  origin = "https://" + host,
  secret = randomBytes(32).toString("hex");
mkdirSync(".cache", { recursive: true });
const dir = mkdtempSync(".cache/cloud-");
copyFileSync("genie.config.json", dir + "/genie.config.json");
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise((r) => probe.close(r));
const env = {
  ...process.env,
  HOST: "0.0.0.0",
  PORT: String(port),
  GENIE_DEPLOYMENT: "cloud",
  RENDER_EXTERNAL_URL: origin,
  GENIE_AUTH_SECRET: secret,
  PUBLIC_URL: origin,
  GENIE_DATA_DIR: resolve(dir, "data"),
  GENIE_PROVIDER: "",
  GENIE_API_KEY: "",
};
const service = spawn(
  process.execPath,
  [resolve("dist/cli/index.js"), "serve"],
  { cwd: dir, env, windowsHide: true },
);
let logs = "",
  browser;
for (const stream of [service.stdout, service.stderr])
  stream.on("data", (x) => (logs += x));
try {
  for (let i = 0; i < 120 && !logs.includes(origin); i++) await delay(100);
  assert.ok(
    logs.includes(origin) && !logs.includes(secret) && !logs.includes("/#"),
    "Expected a public startup URL without credentials",
  );
  browser = await chromium.launch(
    process.platform === "win32" ? { channel: "msedge" } : {},
  );
  const context = await browser.newContext();
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    const headers = await req.allHeaders();
    const resp = await new Promise((ok, fail) => {
      const r = request(
        {
          port,
          hostname: "127.0.0.1",
          path: url.pathname,
          method: req.method(),
          headers: { ...headers, host },
        },
        (s) => {
          const chunks = [];
          s.on("data", (b) => chunks.push(b));
          s.on("end", () =>
            ok({
              status: s.statusCode,
              body: Buffer.concat(chunks),
              headers: Object.fromEntries(
                Object.entries(s.headers)
                  .filter(
                    ([k]) =>
                      ![
                        "connection",
                        "transfer-encoding",
                        "keep-alive",
                      ].includes(k),
                  )
                  .map(([k, v]) => [k, String(v)]),
              ),
            }),
          );
        },
      );
      r.on("error", fail);
      r.end(req.postDataBuffer() ?? undefined);
    });
    await route.fulfill(resp);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page.getByLabel("Studio secret").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("AI assistant", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.cookie), "");
  assert.ok(await page.getByRole("button", { name: "Send" }).isDisabled());
  for (const width of [1366, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(120);
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1),
      "Overflow at " + width,
    );
    await page.screenshot({ path: dir + "/cloud-" + width + ".png" });
  }
  await page.evaluate(async () => {
    const r = await fetch("/conversations", {
      method: "POST",
      headers: { "X-Genie": "1", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "append",
        question: "Example",
        answer: "Saved reply",
      }),
    });
    if (!r.ok) throw Error("Storage failed");
  });
  await page.reload();
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Example").click();
  await page.getByText("Saved reply", { exact: true }).waitFor();
  page.once("dialog", (d) => d.accept("Renamed"));
  await button("Rename Example").click();
  await button("Renamed").waitFor();
  page.once("dialog", (d) => d.accept());
  await button("Delete message from assistant").click();
  await page
    .getByText("Saved reply", { exact: true })
    .waitFor({ state: "detached" });
  page.once("dialog", (d) => d.accept());
  await button("Delete Renamed").click();
  await button("Renamed").waitFor({ state: "detached" });
  await button("Temporary chat").click();
  await button("Leave temporary chat").waitFor();
  await button("Sign out").click();
  await page.getByLabel("Studio secret").waitFor();
  assert.ok(!logs.includes(secret));
  assert.deepEqual(errors, []);
  console.log("Cloud CLI, login, session, layout and logout passed", dir);
} finally {
  service.kill();
  await browser?.close();
}
