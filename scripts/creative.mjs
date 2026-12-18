import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { authorize } from "../dist/authorization/index.js";
import { save, local } from "../dist/domain/fs.js";
import { begin, execute } from "../dist/orchestration/index.js";
import { taskFor } from "../dist/generation/plan.js";

// These are authored local model responses. The MCP transport, toolchain, database,
// browser, and scanners are real. No weights or third-party media are needed.
const ui = (action, target = "", input = "", expected = "") => ({
  kind: "ui",
  action,
  target,
  input,
  expected,
  status: 0,
});
const http = (target, status, expected) => ({
  kind: "http",
  action: "GET",
  target,
  input: "",
  expected,
  status,
});
const spec = {
  architecture: [
    "Independent audio and drawing components with a local metadata endpoint",
  ],
  excludedNames: [],
  blockers: [],
  behaviors: [
    {
      behavior: "Load a recording, start playback and pause it.",
      support: [0],
      checks: [
        ui("upload-tone", "Import track"),
        ui("click", "Start"),
        ui("playing", "Preview"),
        ui("click", "Pause"),
        ui("paused", "Preview"),
      ],
    },
    {
      behavior: "Draw a stroke then undo and restore the transparent surface.",
      support: [0],
      checks: [
        ui("drag", "Sketch", "[0.2,0.5,0.8,0.5]"),
        ui("pixel", "Sketch", "[0.5,0.5]", "#009688ff"),
        ui("click", "Undo"),
        ui("pixel", "Sketch", "[0.5,0.5]", "#00000000"),
      ],
    },
    {
      behavior:
        "Keep the title after refresh and expose a validated title endpoint.",
      support: [0],
      checks: [
        ui("fill", "Title", "Session 7"),
        ui("reload"),
        ui("value", "Title", "", "Session 7"),
        http("/title?q=Blue", 200, "Blue"),
        http("/title?q=", 422, ""),
      ],
    },
  ],
};
const modules = [
  {
    name: "Playback",
    behaviors: [0],
    contract: "Export Player component",
    files: ["web/src/audio/Player.tsx"],
    dependencies: [],
  },
  {
    name: "Drawing",
    behaviors: [1],
    contract: "Export Pad component",
    files: ["web/src/editor/Pad.tsx"],
    dependencies: [],
  },
  {
    name: "Metadata",
    behaviors: [2],
    contract: "GET /title?q= returns the title",
    files: ["backend/app/main.py"],
    dependencies: [],
  },
  {
    name: "Workspace",
    behaviors: [0, 1, 2],
    contract: "Compose controls with a persistent title",
    files: ["web/src/App.tsx"],
    dependencies: [0, 1, 2],
  },
];
const code = [
  `import React,{useRef} from 'react'
export function Player(){
 const ref=useRef<HTMLAudioElement>(null)
 return <section><label>Import track<input type="file" accept="audio/*" onChange={e=>{
 const file=e.currentTarget.files?.[0]
 const el=ref.current
 if(file&&el){ if(el.src)URL.revokeObjectURL(el.src);el.src=URL.createObjectURL(file)}
 }}/></label><audio aria-label="Preview" ref={ref} controls/>
 <button onClick={()=>ref.current?.play()}>Start</button>
 <button onClick={()=>ref.current?.pause()}>Pause</button></section>
}`,
  `import React,{useRef} from 'react'
export function Pad(){
 const ref=useRef<HTMLCanvasElement>(null)
 const active=useRef(false)
 const last=useRef<ImageData | null>(null)
 const ctx=()=>ref.current!.getContext('2d')!
 return <section><canvas width={240} height={120} aria-label="Sketch" ref={ref}
 onPointerDown={e=>{
 const c=ctx()
 last.current=c.getImageData(0,0,240,120)
 c.lineWidth=8;c.strokeStyle='#009688';c.beginPath()
 c.moveTo(e.nativeEvent.offsetX,e.nativeEvent.offsetY)
 active.current=true
 }}
 onPointerMove={e=>{if(active.current){ctx().lineTo(e.nativeEvent.offsetX,e.nativeEvent.offsetY);ctx().stroke()}}}
 onPointerUp={()=>{active.current=false}}/>
 <button onClick={()=>{if(last.current)ctx().putImageData(last.current,0,0)}}>Undo</button></section>
}`,
  `from fastapi import FastAPI, Query

app = FastAPI()


@app.get("/title")
def title(q: str = Query(min_length=1)) -> dict[str, str]:
    return {"title": q}
`,
  `import React from 'react'
import {Player} from './audio/Player'
import {Pad} from './editor/Pad'
export default function App(){
 return <main><label>Title<input defaultValue={localStorage.getItem('title')??''} onChange={e=>localStorage.setItem('title',e.target.value)}/></label><Player/><Pad/></main>
}`,
];
const patch = (i) => ({
  files: [{ path: modules[i].files[0], content: code[i] }],
});
const dir = "test-" + randomUUID(),
  manifest = dir + "/manifest.json",
  path = dir + "/requirements.json";
save(local(path), { requirements: spec.behaviors.map((b) => b.behavior) });
save(local(manifest), {
  basis: "owned",
  purpose: "local-clean-room",
  permission: "Synthetic integration test only",
  inputs: [{ path, role: "requirements" }],
});
authorize(manifest);
const id = begin(manifest);
const answers = [spec, { modules }, patch(1), patch(2), patch(3)];
const model = {
  async ask(_prompt, _data, schema) {
    return schema.parse(answers.shift());
  },
};
try {
  await execute(id, "planned", undefined, { model });
  const client = new Client({ name: "local-builder", version: "1.0.0" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["dist/cli/index.js", "mcp", "--builder-run", id],
      }),
    );
    const names = (await client.listTools()).tools.map((t) => t.name);
    assert(!names.includes("genie_get_evidence"));
    const task = (
      await client.callTool({ name: "genie_task", arguments: { run: id } })
    ).structuredContent;
    assert.equal(task.module, 0);
    const result = await client.callTool({
      name: "genie_submit",
      arguments: { run: id, module: 0, base: task.base, ...patch(0) },
    });
    assert.equal(
      result.structuredContent?.modules.completed,
      1,
      JSON.stringify(result.content),
    );
  } finally {
    await client.close();
  }
  assert.equal(taskFor(id).module, 1);
  const final = await execute(id, "finalized", undefined, {
    model,
    progress: (s) => console.error(s.stage, s.modules?.completed),
  });
  assert.equal(answers.length, 0);
  assert.equal(final.status, "completed");
  console.log("PASS", id, final.checks);
  rmSync(local(final.output), { recursive: true });
} finally {
  rmSync(local(dir), { recursive: true });
}
