import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { readFileSync, existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

// Create a private, reproducible ten-second WAV fixture with no external assets.
function tone() {
  const rate = 8000,
    size = rate * 10 * 2;
  const bytes = Buffer.alloc(size + 44);
  bytes.write("RIFF");
  bytes.writeUInt32LE(size + 36, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++)
    bytes.writeInt16LE(
      Math.round(700 * Math.sin((i * 440 * 2 * Math.PI) / rate)),
      44 + 2 * i,
    );
  return { name: "test-tone.wav", mimeType: "audio/wav", buffer: bytes };
}

async function run(page, q) {
  const field = page.getByLabel(q.target, { exact: true });
  switch (q.action) {
    case "fill":
      return field.fill(q.input);
    case "click":
      return page.getByRole("button", { name: q.target, exact: true }).click();
    case "see":
      return page
        .getByText(q.expected, { exact: false })
        .first()
        .waitFor({ state: "visible" });
    case "select":
      return field.selectOption(q.input);
    case "press":
      return field.press(q.input);
    case "reload":
      return page.reload();
    case "value":
      return assert.equal(await field.inputValue(), q.expected);
    case "upload-tone":
      return field.setInputFiles(tone());
    case "playing":
    case "paused": {
      const state = () =>
        field.evaluate((el) => {
          if (!(el instanceof HTMLMediaElement) || el.error || !el.currentSrc)
            throw Error("Expected loaded media");
          return { paused: el.paused, time: el.currentTime, ended: el.ended };
        });
      const start = await state();
      await delay(500);
      const end = await state();
      if (q.action === "playing")
        assert(
          !end.paused && end.time > start.time,
          "Media clock did not advance",
        );
      else
        assert(
          end.paused && !end.ended && end.time === start.time,
          "Expected paused media",
        );
      break;
    }
    case "drag": {
      const [x1, y1, x2, y2] = JSON.parse(q.input);
      await field.scrollIntoViewIfNeeded();
      const box = await field.boundingBox();
      assert(box, "Expected visible drag surface");
      await page.mouse.move(box.x + x1 * box.width, box.y + y1 * box.height);
      await page.mouse.down();
      await page.mouse.move(box.x + x2 * box.width, box.y + y2 * box.height, {
        steps: 12,
      });
      await page.mouse.up();
      break;
    }
    case "pixel": {
      const actual = await field.evaluate((canvas, [x, y]) => {
        const ctx = canvas.getContext("2d");
        return (
          "#" +
          Array.from(
            ctx.getImageData(
              Math.floor(x * canvas.width),
              Math.floor(y * canvas.height),
              1,
              1,
            ).data,
          )
            .map((v) => v.toString(16).padStart(2, "0"))
            .join("")
        );
      }, JSON.parse(q.input));
      assert.equal(actual, q.expected.toLowerCase(), "Unexpected canvas pixel");
      break;
    }
    default:
      throw Error("Unsupported browser action");
  }
}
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
  const started = performance.now();
  await page.goto("http://127.0.0.1:4173");
  assert(performance.now() - started < 10000, "Startup budget exceeded");
  const unnamed = await page.evaluate(
    () =>
      Array.from(
        document.querySelectorAll(
          "button,input:not([type=hidden]),select,textarea",
        ),
      ).filter(
        (el) =>
          !el.textContent.trim() &&
          !el.getAttribute("aria-label") &&
          !el.getAttribute("aria-labelledby") &&
          !el.labels?.length &&
          !el.title &&
          !el.querySelector("img[alt]"),
      ).length,
  );
  assert.equal(unnamed, 0, "Give every interactive control an accessible name");
  if (existsSync("/browser/node_modules/@sparticuz/chromium")) {
    const preview = await page.screenshot({ type: "jpeg", quality: 70 });
    if (preview.length < 300000)
      console.log("GENIE_PREVIEW " + preview.toString("base64"));
  }
  for (const [i, q] of JSON.parse(
    readFileSync("checks.json", "utf8"),
  ).entries()) {
    console.log("Browser step", i, q.action, q.target);
    await run(page, q);
  }
  if (errors.length) throw errors[0];
  console.log("Browser assertions passed");
} finally {
  await browser?.close();
  await server.close();
}
