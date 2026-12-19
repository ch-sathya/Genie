import { chromium } from "@playwright/test";
import { approveRequest } from "../dist/authorization/request.js";
import { dispatch } from "../dist/commands/index.js";
import { studio } from "../dist/studio/server.js";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const control = new AbortController();
const browser = await chromium.launch(
  process.platform === "win32"
    ? { channel: "msedge" }
    : process.env.CHROMIUM
      ? { executablePath: process.env.CHROMIUM }
      : {},
);
const problems = [];
mkdirSync(".cache/screens", { recursive: true });
try {
  async function analyzed(text) {
    const manifest = approveRequest(text);
    return (await dispatch("analyze", { manifest }, control.signal)).id;
  }
  const baseline = await analyzed("Include a score counter");
  const currentId = await analyzed("Include a countdown");
  const link = await studio(0, control.signal);
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 160));
  });
  await page.goto(link);
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function audit(name, width) {
    await page.waitForTimeout(150);
    const issues = await page.evaluate(() => {
      const list = [];
      if (document.body.scrollWidth > innerWidth + 1)
        list.push("overflow " + document.body.scrollWidth);
      for (const el of document.querySelectorAll(
        "button,a,input,textarea,select",
      )) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || el.closest(".recent,.tracks")) continue;
        if (r.left < -1 || r.right > innerWidth + 1)
          list.push("outside " + el.outerHTML.slice(0, 80));
        if (
          el.tagName === "BUTTON" &&
          !el.innerText.trim() &&
          !el.ariaLabel &&
          !el.title
        )
          list.push("unlabelled " + el.outerHTML.slice(0, 90));
      }
      if (
        document.querySelectorAll("[id]").length !==
        new Set([...document.querySelectorAll("[id]")].map((el) => el.id)).size
      )
        list.push("duplicate id");
      return list;
    });
    problems.push(...issues.map((issue) => width + " " + name + " " + issue));
    if (
      !["Skill library", "Settings", "Investigation", "System health"].includes(
        name,
      )
    )
      await page.screenshot({
        path: ".cache/screens/" + name + "-" + width + ".png",
        fullPage: true,
      });
  }
  for (const width of [1366, 1024, 851, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1366 ? 820 : 844 });
    const menu = async () => {
      if (width <= 850) await button("Menu").click();
    };
    await page.getByLabel("Wish", { exact: true }).waitFor();
    await audit("Home", width);
    if (width === 1366) {
      await page.getByLabel("Wish", { exact: true }).fill("Test");
      assert.ok(await button("Grant wish").isDisabled());
      await page.locator(".approve input").check();
      assert.ok(await button("Grant wish").isEnabled());
      await page.getByLabel("Capability").selectOption("software");
      assert.ok(await button("Grant wish").isDisabled());
    }
    for (const name of [
      "AI assistant",
      "Investigation",
      "Model manager",
      "System health",
      "Analysis Lab",
      "Tool manager",
      "Skill library",
      "Settings",
      "Game builder",
    ]) {
      await menu();
      await button(name).click();
      await page.locator("h1").first().waitFor();
      if (name === "System health") await page.getByText(/Node v/).waitFor();
      if (name === "Model manager")
        await button("Test configured model").waitFor();
      if (name === "Analysis Lab") {
        await page.getByLabel("Analysis provider").selectOption("trace");
        await page.locator(".lab input[type=file]").setInputFiles({
          name: "sample.log",
          mimeType: "text/plain",
          buffer: Buffer.from("Engine ready\npassword=demo"),
        });
        assert.ok(await button("Analyze file").isDisabled());
        await page.locator(".lab input[type=checkbox]").check();
        await button("Analyze file").click();
        await page
          .getByText("Engine ready", { exact: false })
          .first()
          .waitFor();
        assert.ok(
          !(await page.locator(".lab pre").innerText()).includes(
            "password=demo",
          ),
        );
        await page.getByLabel("Search observations").fill("Engine");
        await page.getByText("1 matching observations").waitFor();
      }
      if (name === "AI assistant") {
        await page.getByLabel("Message").fill("Hello");
        assert.ok(await button("Send").isEnabled());
        await button("Clear").click();
        assert.equal(await page.getByLabel("Message").inputValue(), "");
      }
      await audit(name, width);
    }
    await button("Shuffle layout").click();
    if (width <= 850) {
      await menu();
      await button("Close menu").click();
      await menu();
      await page.keyboard.press("Escape");
    }

    await menu();
    await button("Genie home").click();
    await button("Build a game").click();
    await page.goBack();
    await button("Build a game").waitFor();
    await menu();
    await page.getByRole("link", { name: "Video editor" }).click();
    await button("Title").click();
    await page
      .getByLabel("Title text", { exact: true })
      .last()
      .fill("Studio test");
    await button("Delete title").last().click();
    await button("Caption").click();
    await button("Undo").click();
    await button("Redo").click();
    await audit("Editor", width);
    await button("Delete title").last().click();
    await page.getByRole("link", { name: "Return to Genie Studio" }).click();
    await button("Build a game").waitFor();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await button("Investigation").click();
  await page.getByLabel("Saved investigations").selectOption(currentId);
  await page.getByLabel("Baseline investigation").selectOption(baseline);
  await button("Compare runs").click();
  await page.getByText("1 added, 1 removed").waitFor();
  await page.getByLabel("Search evidence").fill("countdown");
  await button("Search").click();
  await page.locator(".fact").first().click();
  await button("Reset").click();
  for (const ext of ["MD", "JSON"]) {
    const [report] = await Promise.all([
      page.waitForEvent("download"),
      button("Export " + ext).click(),
    ]);
    assert.match(readFileSync(await report.path(), "utf8"), /countdown/);
  }
  await button("New wish").click();
  await button("Build a game").click();
  await page.getByLabel("Game title").fill("Orbit Maze");
  await page.getByLabel("Maze seed").fill("527");
  await page.getByLabel("Palette").selectOption("lagoon");
  await button("Build and play").click();
  await page.locator("iframe.play").waitFor();
  const frame = page.frameLocator("iframe.play");
  await frame.getByText("Orbit Maze").waitFor();
  await audit("Game", 1280);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('a[download="game.html"]').click(),
  ]);
  const path = await download.path();
  const source = readFileSync(path, "utf8");
  const level = JSON.parse(source.match(/const level\s*=\s*(\{.*?\});/)[1]);
  const { n, start, exit, gems, open } = level;
  assert.equal(level.seed, 527);
  assert.equal(level.theme, "lagoon");
  let current = start;
  for (const goal of [...gems, exit]) {
    const queue = [[current, []]],
      seen = new Set([current]);
    for (const [pos, keys] of queue) {
      if (pos === goal) {
        for (const key of keys)
          await frame.getByRole("button", { name: key }).click();
        current = goal;
        break;
      }
      for (const [d, key] of [
        [1, "Right"],
        [-1, "Left"],
        [n, "Down"],
        [-n, "Up"],
      ]) {
        if (open.includes(pos + d) && !seen.has(pos + d)) {
          queue.push([pos + d, [...keys, key]]);
          seen.add(pos + d);
        }
      }
    }
  }
  await frame.getByText(/You escaped/).waitFor();
  await frame.getByRole("button", { name: "Restart" }).click();
  await frame.getByText(/Collect the diamonds/).waitFor();
  const id = await page.locator("iframe.play").getAttribute("src");
  console.log("Playable export:", id.replace("/play/", "output/wish-"));
  const standalone = await browser.newPage();
  await download.saveAs(".cache/screens/game.html");
  await standalone.goto(pathToFileURL(".cache/screens/game.html").href);
  await standalone.getByText("Orbit Maze").waitFor();
  await button("Delete wish").click();
  await page.getByRole("dialog").getByText("Cancel").click();
  await button("Delete wish").click();
  await button("Delete permanently").click();
  await page.locator("dialog").waitFor({ state: "detached", timeout: 5000 });
  await button("Build a game").waitFor();
  assert.ok(
    readFileSync(id.replace("/play/", "output/wish-"), "utf8").includes(
      "Orbit Maze",
    ),
  );
  assert.deepEqual(problems, []);
  console.log(
    "Studio navigation, game completion, reset, download and offline launch passed.",
  );
} finally {
  console.log(problems);
  await browser.close();
  control.abort();
}
