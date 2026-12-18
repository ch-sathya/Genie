import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { unzipSync } from "fflate";
import { safe } from "../dist/domain/fs.js";

export async function browserTest(url, scene, poster, studio = false) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 930 },
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 200));
    });
    page.on("response", (r) => {
      if (r.status() >= 400)
        void r.text().then((t) => console.error(t.slice(0, 500)));
    });
    await page.goto(url);
    if (studio) {
      await page.getByRole("heading", { name: /what would/i }).waitFor();
      await page.screenshot({ path: "/tmp/studio.png" });
      await page
        .getByRole("main")
        .getByRole("button", { name: "Design a poster" })
        .click();
      assert(
        await page.getByRole("button", { name: "Grant wish" }).isDisabled(),
      );
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Grant wish" }).click();
      await page.getByRole("img", { name: "Verified render" }).waitFor();
      await page
        .getByLabel("Follow up", { exact: true })
        .fill("Use a different palette");
      await page.getByRole("button", { name: "New wish", exact: true }).click();
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
      await page.setViewportSize({ width: 1440, height: 930 });
      await page.getByRole("link", { name: "Video editor" }).click();
    }
    await page.getByRole("checkbox").first().check();
    await page.getByLabel("Import media").setInputFiles([scene, poster]);
    await page.locator(".asset").nth(0).click();
    await page.locator(".asset").nth(1).click();
    await page.getByLabel("track", { exact: true }).fill("1");
    await page.getByLabel("start", { exact: true }).fill("0.2");
    await page.getByLabel("duration", { exact: true }).fill("0.7");
    await page.getByLabel("scale", { exact: true }).fill("0.6");
    await page.getByLabel("fadeIn", { exact: true }).fill("0.1");
    await page.getByRole("button", { name: "Caption", exact: true }).click();
    await page.getByLabel("Caption text").fill("Studio test");
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("button", { name: "Redo" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForTimeout(420);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByLabel("Playhead").focus();
    await page.keyboard.press("Home");
    for (let j = 0; j < 2; j++) await page.keyboard.press("PageUp");
    await page.getByText("Split", { exact: true }).click();
    assert.equal(await page.locator(".track button").count(), 3);
    await page.screenshot({ path: "/tmp/editor.png" });
    await page.getByText("Export MP4", { exact: true }).click();
    await page.locator(".done,[role=alert]").waitFor({ timeout: 30000 });
    if (await page.locator("[role=alert]").count())
      throw Error(await page.locator("[role=alert]").innerText());
    const file = await page
      .getByRole("link", { name: "result.mp4", exact: true })
      .getAttribute("href");
    const bytes = await (
      await page.request.get(new URL(file, url).href)
    ).body();
    assert.equal(bytes.toString("ascii", 4, 8), "ftyp");
    await page.reload();
    assert.equal(await page.locator(".track button").count(), 3);
    assert.equal(
      await page.getByLabel("Caption text").inputValue(),
      "Studio test",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Browser preview, tracks, split, undo, redo, autosave and MP4 export passed",
    );
  } finally {
    await browser.close();
  }
}
export async function portableTest(zip, scene, poster) {
  const dir = mkdtempSync(join(tmpdir(), "editor-"));
  for (const [file, body] of Object.entries(unzipSync(readFileSync(zip)))) {
    const path = safe(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
  }
  const child = spawn(process.execPath, ["dist/start.mjs"], {
    cwd: join(dir, "editor"),
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const [url] = await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Launch failed");
      }),
    ]);
    await browserTest(String(url).trim(), scene, poster);
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}
