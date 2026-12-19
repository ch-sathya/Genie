import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { local } from "../dist/domain/fs.js";
import { Config } from "../dist/domain/types.js";
const config = local("genie.config.json");
const settings = Config.parse(JSON.parse(readFileSync(config, "utf8")));
if (process.env.GENIE_PROVIDER && process.env.GENIE_PROVIDER !== "gguf")
  throw Error("Set GENIE_PROVIDER=gguf for local model setup");
const model = local(settings.inference.modelPath.replace(/^\.\//, ""));
const expected =
  "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046";
const url =
  "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf";
async function verify(file) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  if (digest.digest("hex") !== expected)
    throw Error(
      "Unexpected SHA256. Existing file preserved. Use model:test for custom models.",
    );
}
if (!existsSync(model)) {
  if (model !== local("models/model.gguf"))
    throw Error(
      "Supply the configured custom GGUF or select models/model.gguf",
    );
  mkdirSync(local("models"), { recursive: true });
  const partial = local("models/model.gguf.part");
  if (existsSync(partial))
    throw Error("Review the existing .part file before retrying.");
  const r = spawnSync(
    "curl",
    [
      "--fail",
      "--location",
      "--proto",
      "=https",
      "--retry",
      "3",
      "--output",
      partial,
      url,
    ],
    { stdio: "inherit" },
  );
  if (r.status !== 0) throw Error("Model download failed");
  await verify(partial);
  if (existsSync(model)) throw Error("Destination changed");
  renameSync(partial, model);
} else await verify(model);
console.log("Verified Qwen2.5-Coder 1.5B SHA256");
if (process.platform === "win32" && settings.inference.runtime !== "native") {
  Object.assign(settings.inference, {
    runtime: "native",
    contextSize: 4096,
    threads: 2,
  });
  writeFileSync(config, JSON.stringify(settings, null, 2) + "\n");
  console.log(
    "Enabled native inference. Reauthorize existing inputs after configuration changes.",
  );
}
