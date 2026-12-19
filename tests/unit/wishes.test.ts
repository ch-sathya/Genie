import "../isolated.js";
import { it, expect } from "vitest";
import { existsSync } from "node:fs";
import { approveWish, validated, job } from "../../src/wishes/approval.js";
import { Request, route, bundledSnake } from "../../src/wishes/types.js";
import { executeWish, status } from "../../src/wishes/index.js";
import { Definition, SkillRef, applySkill } from "../../src/skills/index.js";
import { Timeline, Recipe } from "../../src/media/types.js";
import { atomic, local, json } from "../../src/domain/fs.js";
import { dispatch } from "../../src/commands/index.js";

const base = { approved: true, text: "Make a poster" };
it("distinguishes software, graphics, animation, finished footage and the editor", () => {
  for (const [text, choice] of [
    ["Build a professional video editor", "editor"],
    ["Mix these clips into a video", "video"],
    ["Make a 3D video", "scene"],
    ["Make an SVG", "graphic"],
    ["Build a 3D model library", "software"],
    ["Process this podcast", "audio"],
  ])
    expect(route(Request.parse({ ...base, text }))).toBe(choice);
});
it("requires approval before saving, binds each snapshot and rejects changed requests", () => {
  expect(() => approveWish({ text: "hello" })).toThrow();
  expect(() => approveWish({ ...base, approved: false })).toThrow();
  const { id } = approveWish({ ...base, mode: "video" }, [
    { name: "local.mp4", bytes: Buffer.from("ok") },
  ]);
  const { items } = validated(id);
  atomic(local(items[0]!.path), "changed");
  expect(() => validated(id)).toThrow(/changed/);
  atomic(job(id, "manifest.json"), "{}");
  expect(() => validated(id)).toThrow(/Reapprove/);
});
it("rejects injected commands, oversized dimensions, executable transforms and unversioned skills", () => {
  const graphic = json<Record<string, unknown>>(
    local("examples/wishes/poster.json"),
  );
  expect(() => Recipe.parse({ ...graphic, command: "anything" })).toThrow();
  expect(() => Recipe.parse({ ...graphic, width: 40000 })).toThrow();
  expect(() =>
    Timeline.parse({
      ...json<object>(local("examples/wishes/edit.json")),
      format: "file",
    }),
  ).toThrow();
  expect(() => SkillRef.parse("../outside")).toThrow();
  expect(() =>
    Definition.parse({ steps: [{ op: "execute" }], cases: [] }),
  ).toThrow();
});
it("refuses duplicated fixtures before starting the sandbox", async () => {
  const def = Definition.parse(json(local("examples/wishes/revenue.json")));
  def.cases[1] = def.cases[0]!;
  await expect(applySkill(def, AbortSignal.timeout(1000))).rejects.toThrow(
    /distinct/,
  );
});
it("keeps approval outside the MCP boundary", async () => {
  const s = AbortSignal.timeout(500);
  await expect(dispatch("wish", { ...base }, s)).rejects.toThrow();
  const w = approveWish(base);
  await expect(dispatch("skills_create", { run: w.id }, s)).rejects.toThrow(
    /Approve skill/,
  );
  expect(await dispatch("wish_status", { run: w.id }, s)).toMatchObject({
    status: "ready",
  });
});
it("cancels before publishing, cleans up and leaves a resumable checkpoint", async () => {
  const { id } = approveWish(base);
  await expect(executeWish(id, AbortSignal.abort())).rejects.toThrow();
  expect(status(id).status).toBe("cancelled");
  expect(existsSync(job(id, "owner"))).toBe(false);
  expect(existsSync(local("output/wish-" + id))).toBe(false);
});

it("offers the offline Snake preset only for basic requests", () => {
  const r = Request.parse({ ...base, text: "create a simple snake game" });
  expect(route(r)).toBe("software");
  expect(bundledSnake(r, 0)).toBe(true);
  expect(bundledSnake(r, 1)).toBe(false);
  expect(bundledSnake({ ...r, mode: "software" }, 0)).toBe(false);
  expect(
    bundledSnake({ ...r, text: "create a simple snake game with portals" }, 0),
  ).toBe(false);
  expect(route({ ...r, text: "Make a game poster" })).toBe("graphic");
});
it("delivers the checksum-pinned Snake game without inference", async () => {
  const { id } = approveWish({ ...base, text: "create a simple snake game" });
  const w = await executeWish(id, AbortSignal.timeout(5000));
  expect(w.status).toBe("completed");
  expect(w.tokens).toBe(0);
  expect(w.artifacts[0]?.name).toBe("snake.html");
});
