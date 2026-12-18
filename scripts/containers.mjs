import { settings } from "../dist/authorization/index.js";
import { scaffold, materialize } from "../dist/generation/index.js";
import { inventory } from "../dist/security/index.js";
import { verify } from "../dist/verification/index.js";
import { build } from "../dist/verification/build.js";
import { privateFile, json } from "../dist/domain/fs.js";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import assert from "node:assert/strict";

const stack = json(new URL("../tests/fixtures/stack.json", import.meta.url));
const check = {
  kind: "function",
  action: "double",
  target: "",
  expected: "4",
  input: "[2]",
  status: 0,
};
const api = stack.spec.behaviors[0].checks
  .slice(0, 2)
  .map((q) => ({ ...q, status: q.status === 422 ? 400 : q.status }));
const configs = [
  [
    "api",
    "fastapi",
    {
      "backend/app/main.py": `import pg8000.native
from fastapi import FastAPI, Query

app = FastAPI()


@app.get("/greet")
def greet(name: str = Query(min_length=1)) -> dict[str, str]:
    db = pg8000.native.Connection("postgres", host="127.0.0.1")
    assert db.run("SELECT 1")[0][0] == 1
    db.close()
    return {"message": "Hello " + name}
`,
    },
    stack.spec.behaviors[0].checks.slice(0, 2),
  ],
  ["fullstack", "fastapi", stack.source, stack.spec.behaviors[0].checks],
  [
    "api",
    "node-typescript",
    {
      "backend/src/index.ts": `import Fastify from 'fastify'
export const app=Fastify()
app.get<{Querystring:{name:string}}>('/greet',{schema:{querystring:{type:'object',required:['name'],properties:{name:{type:'string',minLength:1}}}}},request=>({message:'Hello '+request.query.name}))`,
    },
    api,
  ],
  [
    "library",
    "node-javascript",
    {
      "library/src/index.js":
        "/** @param {number} x */\nexport function double(x){return x*2}",
    },
    [check],
  ],
  [
    "library",
    "node-typescript",
    { "library/src/index.ts": "export function double(x:number){return x*2}" },
    [check],
  ],
  [
    "library",
    "fastapi",
    { "library/app/main.py": "def double(x: int) -> int:\n    return 2 * x\n" },
    [check],
  ],
  [
    "web",
    "node-javascript",
    {
      "web/src/App.jsx":
        "import React from 'react';export default function App(){return <p>Hello River</p>}",
    },
    stack.spec.behaviors[0].checks.slice(-1),
  ],
];
for (const [target, backend, source, checks] of configs) {
  if (process.argv[2] && !`${target}-${backend}`.includes(process.argv[2]))
    continue;
  const c = settings();
  Object.assign(c.project, {
    target,
    backend,
    frontend: target === "web" ? "react-javascript" : "react-typescript",
  });
  if (target === "api" && backend === "fastapi")
    c.project.database = "postgresql";
  const files = scaffold(
    c,
    {
      architecture: ["Example"],
      behaviors: [{ behavior: "fixture", support: [0], checks }],
    },
    source,
  );
  const dir = privateFile("tests/" + randomUUID());
  try {
    materialize(dir, files, []);
    const signal = AbortSignal.timeout(180000);
    assert(inventory(files).length);
    if (target === "fullstack") {
      const checks = await verify(dir, files, c, signal);
      console.log(checks);
      assert(checks.length === 4 && checks.every((v) => v.passed));
    } else {
      const r = await build(dir, c, signal);
      assert.equal(r.code, 0, r.log.slice(-2000));
    }
    console.log("PASS", target, backend);
  } catch (e) {
    process.exitCode = 1;
    console.error("FAIL", target, backend, e.message);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
