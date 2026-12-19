import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approveWish } from "../dist/wishes/approval.js";
import { executeWish, artifact } from "../dist/wishes/index.js";
import { json, local } from "../dist/domain/fs.js";
import { studio } from "../dist/studio/server.js";
import { browserTest, portableTest } from "../tests/editor.mjs";

const ctrl = new AbortController();
const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(900000)]);
async function wish(request, files = [], responses = []) {
  const job = approveWish({ approved: true, ...request }, files);
  const model = {
    async ask(_prompt, _data, schema) {
      assert.ok(responses.length, "Unexpected model invocation");
      if (_prompt.startsWith("Choose a compatible registered"))
        return schema.parse({ ref: "new" });
      return schema.parse(responses.shift());
    },
  };
  const result = await executeWish(
    job.id,
    signal,
    (w) => console.log(w.id, w.stage),
    model,
  );
  assert.equal(result.status, "completed");
  assert.equal(responses.length, 0);
  for (const item of result.artifacts) artifact(result.id, item.name);
  return result;
}
function sample(name) {
  return json(local("examples/wishes/" + name + ".json"));
}
function tone() {
  const b = Buffer.alloc(44 + 16000);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(16000, 40);
  for (let i = 0; i < 8000; i++)
    b.writeInt16LE(Math.round(1500 * Math.sin(i * 0.45)), 44 + i * 2);
  return { name: "tone.wav", bytes: b };
}
try {
  const poster = await wish({
    text: "Design a poster",
    recipe: sample("poster"),
  });
  const scene = await wish({ text: "Make a 3D scene" }, [], [sample("scene")]);
  const png = artifact(poster.id, "frame.png"),
    mp4 = artifact(scene.id, "result.mp4");
  const edit = sample("edit");
  edit.clips.push({
    asset: 2,
    track: 2,
    start: 0,
    duration: 1,
    fadeOut: 0.3,
    audioOnly: true,
  });
  await wish({ text: "Composite the clips with sound", recipe: edit }, [
    { name: "animation.mp4", bytes: readFileSync(mp4) },
    { name: "poster.png", bytes: readFileSync(png) },
    tone(),
  ]);
  await wish(
    {
      text: "Mix audio",
      recipe: {
        version: 1,
        kind: "audio",
        format: "wav",
        clips: [
          { asset: 0, start: 0, duration: 1, volume: 0.5 },
          { asset: 0, start: 0.2, duration: 0.6, fadeIn: 0.1 },
        ],
      },
    },
    [tone()],
  );
  await wish({
    text: "Animate the poster",
    recipe: { ...sample("poster"), format: "mp4", duration: 0.5 },
  });
  const { steps, cases } = sample("revenue"),
    sales = [
      {
        name: "sales.json",
        bytes: Buffer.from(JSON.stringify(sample("sales"))),
      },
    ];
  const skill = await wish(
    { text: "Summarize a table by region", mode: "data" },
    sales,
    [
      { create: "regional-revenue" },
      { cases },
      { steps: [{ op: "sort", field: "region" }] },
      { steps },
    ],
  );
  assert.equal(skill.attempts, 1);
  const again = await wish(
    { text: "Summarize sales", skill: skill.skill },
    sales,
  );
  assert.deepEqual(json(artifact(again.id, "result.json")), [
    { region: "north", total: 135 },
    { region: "west", total: 100 },
  ]);
  const url = await studio(0, signal);
  assert.equal((await fetch(new URL("/home", url))).status, 401);
  assert.equal(
    (
      await fetch(new URL("/wish", url), {
        method: "POST",
        headers: { origin: "https://invalid.example" },
      })
    ).status,
    400,
  );
  await browserTest(url, mp4, png, true);
  if (!process.argv.includes("--media-only")) {
    const editor = await wish({ text: "Build a professional video editor" });
    await portableTest(artifact(editor.id, "editor.zip"), mp4, png);
    const { spec, source } = json(local("tests/fixtures/stack.json"));
    const app = await wish(
      {
        text: "Build a fullstack app to greet by name and reject empty input.",
      },
      [],
      [
        { ...spec, excludedNames: [], blockers: [] },
        {
          files: Object.entries(source).map(([path, content]) => ({
            path,
            content,
          })),
        },
      ],
    );
    assert(artifact(app.id, "preview.jpg"));
  }
  console.log("Wish integration suite passed with scripted model responses");
} finally {
  ctrl.abort();
}
