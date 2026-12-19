import { chmodSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { settings } from "../authorization/index.js";
import { checkCredentials } from "../inference/endpoint.js";
import { inspectWeights } from "../inference/index.js";
import { ensure, home, privateFile } from "../domain/fs.js";
import { docker, images, readiness, mount } from "../sandbox/index.js";
import { db, currentDB } from "../security/index.js";

export async function doctor() {
  const problems: string[] = [];
  const warnings: string[] = [];
  const c = settings();
  const native = c.inference.runtime === "native";
  let gguf: ReturnType<typeof inspectWeights>["info"] | undefined;
  let modelValid = false,
    inference = false,
    dockerReady = false,
    llamaImage = false;
  for (const name of [
    "bwrap",
    "prlimit",
    "inkscape",
    "blender",
    "ffmpeg",
    "ffprobe",
    "python3",
  ]) {
    if (!existsSync("/usr/bin/" + name))
      warnings.push("Creative tool unavailable in /usr/bin: " + name);
  }
  try {
    if (
      c.project.database === "postgresql" &&
      !existsSync(
        join(
          home,
          "node_modules/@embedded-postgres/linux-x64/native/bin/postgres",
        ),
      )
    )
      problems.push("Missing optional PostgreSQL runtime");
    if (c.endpoint) {
      checkCredentials(c.endpoint);
      inference = true;
    } else {
      gguf = inspectWeights(c).info;
      modelValid = true;
      if (native) {
        const { getLlama } = await import("node-llama-cpp");
        const probe = await getLlama({
          gpu: false,
          build: "never",
          skipDownload: true,
          progressLogs: false,
          dryRun: true,
        });
        await probe.dispose();
        inference = true;
      }
    }
  } catch (e) {
    problems.push((e as Error).message);
  }
  const modelIssues = problems.length;
  try {
    await readiness();
    dockerReady = true;
    const controller = await docker(["info", "--format", "{{.CgroupDriver}}"]);
    if (controller.code || controller.log.trim() === "none")
      warnings.push(
        "Docker cgroup delegation is unavailable. Verify CPU, memory and PID enforcement before production use.",
      );
    for (const image of Object.values(images)) {
      const r = await docker([
        "image",
        "inspect",
        "--format",
        "{{.Id}}",
        image,
      ]);
      if (image === images.llama) {
        llamaImage = r.code === 0;
        continue;
      }
      if (r.code !== 0) problems.push("Missing " + image);
    }
  } catch {
    problems.push("Rootless Docker unavailable or missing seccomp");
  }
  for (const k of ["npm", "PyPI"])
    if (!currentDB(k))
      problems.push("Missing or stale " + k + " advisory database");
  const builds =
    dockerReady &&
    problems.length === modelIssues &&
    !problems.includes("Missing optional PostgreSQL runtime");
  if (!native && !c.endpoint) {
    inference = modelValid && dockerReady && llamaImage;
    if (dockerReady && !llamaImage) problems.push("Missing " + images.llama);
  }
  return {
    ready: !problems.length,
    node: process.version,
    problems,
    warnings,
    capabilities: {
      analysis: true,
      inference,
      builds,
      creative: !warnings.some((w) => w.startsWith("Creative tool")),
    },
    modelValid,
    gguf,
    provider: c.endpoint?.provider ?? "llama.cpp",
    model: c.endpoint?.model ?? c.inference.modelPath,
    endpoint: c.endpoint?.url,
  };
}
export async function prepare(signal: AbortSignal) {
  const run = async (args: string[]) => {
    const r = await docker(
      args,
      AbortSignal.any([signal, AbortSignal.timeout(900000)]),
    );
    ensure(!r.code, "Preparation failed: " + r.log.slice(-600));
    return r.log;
  };
  await readiness(signal);
  const ca = process.env.CODEX_PROXY_CERT;
  const opts = ca ? ["--secret", "id=proxy_ca,src=" + ca] : [];
  for (const target of ["stack", "python"])
    await run([
      "build",
      ...opts,
      "-f",
      join(home, "docker/sandbox/Dockerfile"),
      "--target",
      target,
      "-t",
      "genie-" + target + ":1",
      home,
    ]);
  for (const name of ["semgrep", "osv"])
    await run([
      "build",
      ...opts,
      "-f",
      join(
        home,
        "docker/security/",
        name === "osv" ? "osv.Dockerfile" : "Dockerfile",
      ),
      "-t",
      "genie-" + name + ":1",
      home,
    ]);
  await run(["pull", images.secrets]);

  mkdirSync(privateFile("db"), { recursive: true, mode: 0o700 });
  chmodSync(db(), 0o777);
  const certs = "/etc/ssl/certs/ca-certificates.crt";
  ensure(
    existsSync(certs),
    "Linux CA bundle required for advisory preparation",
  );
  const logs = await run([
    "run",
    "--rm",
    "--read-only",
    "--cap-drop=ALL",
    "--user=1000:1000",
    "--tmpfs",
    "/tmp:size=800m",
    "-e",
    "HOME=/db",
    "-e",
    "XDG_CACHE_HOME=/db",
    "-e",
    "OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY=/db",
    "-e",
    "SSL_CERT_FILE=/ca.pem",
    ...mount(certs, "/ca.pem"),
    ...mount(db(), "/db", true),
    ...mount(
      join(home, "templates/library/package-lock.json"),
      "/catalog/package-lock.json",
    ),
    ...mount(join(home, "templates/python-api/uv.lock"), "/catalog/uv.lock"),
    images.osv,
    "scan",
    "source",
    "--offline",
    "--download-offline-databases",
    "-L",
    "/catalog/package-lock.json",
    "-L",
    "/catalog/uv.lock",
  ]);
  ensure(
    !logs.includes("could not load db") &&
      currentDB("npm") &&
      currentDB("PyPI"),
    "Database preparation incomplete",
  );
  const c = settings();
  if (!c.endpoint && c.inference.runtime !== "native")
    await run(["pull", images.llama]);
  return doctor();
}
