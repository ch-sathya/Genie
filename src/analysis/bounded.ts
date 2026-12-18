import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { home } from "../domain/fs.js";
import type { Asset } from "../domain/types.js";
import type { Evidence } from "../evidence/types.js";
type Analysis = { files: Asset[]; evidence: Evidence };
export async function boundedAnalysis(
  assets: Asset[],
  outer: AbortSignal,
): Promise<Analysis> {
  const signal = AbortSignal.any([outer, AbortSignal.timeout(60000)]);
  signal.throwIfAborted();
  const worker = new Worker(join(home, "dist/analysis/worker.js"), {
    workerData: assets,
    resourceLimits: { maxOldGenerationSizeMb: 384 },
    execArgv: [],
  });
  try {
    const result = await new Promise<Analysis>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
      worker.once("error", reject);
      worker.once("exit", () =>
        reject(Error("Analysis worker exited without results")),
      );
      worker.once("message", (value) =>
        value.error ? reject(Error(value.error)) : resolve(value),
      );
    });
    for (const f of result.files) f.bytes = Buffer.from(f.bytes);
    return result;
  } finally {
    await worker.terminate();
  }
}
