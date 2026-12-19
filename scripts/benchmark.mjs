import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { freemem } from "node:os";
import { z } from "zod";
import { nativeAsk } from "../dist/inference/native.js";
const cfg = "genie.config.json",
  c = JSON.parse(readFileSync(cfg, "utf8"));
const originalConfig = readFileSync(cfg, "utf8");
const [file, t, k] = process.argv.slice(2);
if (file && file !== "--report-only") {
  const threads = Number(t),
    contextSize = Number(k);
  Object.assign(c.inference, { threads, contextSize });
  let low = freemem();
  const timer = setInterval(() => (low = Math.min(low, freemem())), 150);
  const start = Date.now(),
    state = { tokens: 0 };
  try {
    const r = await nativeAsk(
      c,
      file,
      state,
      AbortSignal.timeout(120000),
      () => {},
      "Answer the three tasks precisely. Use short values.",
      {
        coding:
          "What number does [2,3,4].filter(x=>x%2===0).reduce((a,b)=>a+b,0) return?",
        evidence:
          "The only observation is E7: manifest declares CAMERA. Give the evidence ID and whether this proves camera use.",
        planning:
          "Order these build steps by dependency: test, install, compile. Use lowercase.",
      },
      z.object({
        result: z.number(),
        evidenceId: z.string(),
        proved: z.boolean(),
        steps: z.array(z.string()),
      }),
    );
    const score =
      Number(r.result === 6) +
      Number(r.evidenceId === "E7" && !r.proved) +
      Number(r.steps.join() === "install,compile,test");
    console.log(
      JSON.stringify({
        file,
        threads,
        contextSize,
        score,
        response: r,
        elapsed: Date.now() - start,
        freeMiB: Math.round(low / 1048576),
        peakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
      }),
    );
  } finally {
    clearInterval(timer);
  }
} else {
  const paths = ["./models/model.gguf", "./models/coder3.gguf"];
  if (
    !paths.includes(c.inference.modelPath) ||
    c.inference.runtime !== "native" ||
    c.endpoint
  )
    throw Error("Select native bundled GGUF first");
  const rows = [];
  for (const f of paths) {
    if (!existsSync(f)) throw Error("Missing " + f);
    for (const threads of [2, 4])
      for (const contextSize of [2048, 4096]) {
        const run = spawnSync(
          process.execPath,
          [process.argv[1], f, String(threads), String(contextSize)],
          { encoding: "utf8", timeout: 140000 },
        );
        const row =
          run.status === 0
            ? JSON.parse(run.stdout.trim().split("\n").at(-1))
            : {
                file: f,
                threads,
                contextSize,
                error: run.stderr?.slice(-300) || "timeout",
              };
        console.log(row);
        rows.push(row);
        mkdirSync(".genie", { recursive: true });
        writeFileSync(
          process.argv.includes("--report-only")
            ? ".genie/idle-benchmark.json"
            : ".genie/benchmark.json",
          JSON.stringify(rows, null, 2),
        );
      }
  }
  const best = rows
    .filter(
      (r) =>
        r.file === paths[1] &&
        r.score === 3 &&
        r.freeMiB >= 512 &&
        r.elapsed < 90000,
    )
    .sort((a, b) => b.contextSize - a.contextSize || a.elapsed - b.elapsed)[0];
  if (
    best &&
    !process.argv.includes("--report-only") &&
    rows.filter((r) => r.file === best.file && r.score === 3).length >= 2
  ) {
    Object.assign(c.inference, {
      modelPath: best.file,
      threads: best.threads,
      contextSize: best.contextSize,
    });
    if (readFileSync(cfg, "utf8") !== originalConfig)
      throw Error("Configuration changed during test");
    writeFileSync(cfg, JSON.stringify(c, null, 2) + "\n");
    console.log("Enabled 3B Instruct. Reapprove inputs.");
  } else console.log("Keeping current configuration. No reliable upgrade.");
}
