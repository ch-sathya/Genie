import { parentPort, workerData } from "node:worker_threads";
import { analyze } from "./index.js";
import type { Asset } from "../domain/types.js";
import { expand } from "../artifacts/index.js";

const inputs = (workerData as Asset[]).map((a) => ({
  ...a,
  bytes: Buffer.from(a.bytes),
}));
try {
  const { files, skipped } = await expand(inputs);
  const { evidence } = await analyze(inputs, { files, skipped });
  parentPort!.postMessage({ evidence, files });
} catch (e) {
  const detail =
    e instanceof Error &&
    /budget|limit|archive|Unsupported|Empty requirements/.test(e.message)
      ? e.message.slice(0, 120)
      : "Malformed or unsupported reference data";
  parentPort!.postMessage({ error: detail });
}
