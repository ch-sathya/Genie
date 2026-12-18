import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import binary from "/browser/node_modules/@sparticuz/chromium/build/esm/index.js";
import { url, signal } from "/edition/dist/start.mjs";

const browser = await chromium.launch({
  executablePath: await binary.executablePath(),
  args: binary.args.filter((arg) => !arg.startsWith("--disable-web-security")),
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400)
      console.error("HTTP", new URL(r.url()).pathname, r.status());
  });
  page.on("pageerror", (e) => console.error(e.message));
  const start = performance.now();
  await page.goto(url);
  await page.waitForTimeout(250);
  console.log((await page.locator("body").innerText()).slice(0, 100));
  await page.getByRole("button", { name: "Title", exact: true }).click();
  assert.ok(
    performance.now() - start < 10000,
    "Editor startup exceeded ten seconds",
  );
  await page.getByLabel("Title text").fill("Motion test");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Redo" }).click();
  await page.reload();
  assert.equal(await page.getByLabel("Title text").inputValue(), "Motion test");
  assert.ok(await page.getByText("Export MP4", { exact: true }).isDisabled());
  await page.getByRole("checkbox").check();
  assert.ok(await page.getByText("Export MP4", { exact: true }).isEnabled());
  assert.deepEqual(errors, []);
  console.log("Timeline acceptance passed");
} finally {
  signal.abort();
  await browser.close();
}
