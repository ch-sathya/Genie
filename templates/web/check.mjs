import { chromium } from "playwright-core";
import { preview } from "vite";
import { readFileSync, existsSync } from "node:fs";
const opts = { headless: true };
if (existsSync("/browser/node_modules/@sparticuz/chromium")) {
  const { default: binary } =
    await import("/browser/node_modules/@sparticuz/chromium/build/esm/index.js");
  opts.executablePath = await binary.executablePath();
  opts.args = binary.args;
}
const server = await preview({
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch(opts);
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.goto("http://127.0.0.1:4173");
  for (const q of JSON.parse(readFileSync("checks.json", "utf8"))) {
    if (q.action === "fill")
      await page.getByLabel(q.target, { exact: true }).fill(q.input);
    if (q.action === "click")
      await page.getByRole("button", { name: q.target, exact: true }).click();
    if (q.action === "see")
      await page
        .getByText(q.expected, { exact: false })
        .first()
        .waitFor({ state: "visible" });
  }
  if (errors.length) throw errors[0];
  console.log("Browser assertions passed");
} finally {
  await browser?.close();
  await server.close();
}
