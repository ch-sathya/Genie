import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { ensure } from "../domain/fs.js";
export const images = {
  node: "genie-stack:1",
  python: "genie-python:1",
  semgrep: "genie-semgrep:1",
  secrets:
    "zricethezav/gitleaks@sha256:691af3c7c5a48b16f187ce3446d5f194838f91238f27270ed36eef6359a574d9",
  osv: "genie-osv:1",
  llama:
    "ghcr.io/ggml-org/llama.cpp@sha256:cfef440273086f0ee90eb12760ec5759036e43e8e34288ad7479e94f13127ca6",
};
export type Result = { code: number; log: string };
export function docker(
  args: string[],
  signal: AbortSignal = AbortSignal.timeout(30000),
): Promise<Result> {
  signal.throwIfAborted();
  ensure(
    !process.env.DOCKER_HOST || process.env.DOCKER_HOST.startsWith("unix:///"),
    "Only local Docker sockets allowed",
  );
  ensure(
    !process.env.DOCKER_CONTEXT || process.env.DOCKER_CONTEXT === "default",
    "Use a local default Docker context",
  );
  return new Promise((resolve, reject) => {
    const userSocket = "/run/user/" + process.getuid?.() + "/docker.sock";
    const endpoint =
      process.env.DOCKER_HOST ??
      "unix://" +
        (existsSync(userSocket) ? userSocket : "/var/run/docker.sock");
    const child = spawn("docker", ["--host=" + endpoint, ...args], {
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      signal,
      killSignal: "SIGKILL",
    });
    let log = "",
      overflow = false;
    function append(data: Buffer) {
      if (log.length + data.length > 1024 * 1024) {
        overflow = true;
        child.kill("SIGKILL");
        return;
      }
      log += data.toString();
    }
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.on("error", reject);
    child.on("close", (code) =>
      overflow
        ? reject(Error("Process output limit exceeded"))
        : resolve({ code: code ?? -1, log }),
    );
  });
}
export async function readiness(signal?: AbortSignal) {
  const info = await docker(
    ["info", "--format", "{{json .SecurityOptions}}"],
    signal,
  );
  ensure(
    info.code === 0 &&
      info.log.includes("name=rootless") &&
      info.log.includes("name=seccomp"),
    "Rootless Docker with seccomp required",
  );
}
export function isolation(name: string, inference = false) {
  return [
    "run",
    "--rm",
    "--pull=never",
    "--name",
    name,
    "--network=none",
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--user=1000:1000",
    "--pids-limit=192",
    "--cpus=2",
    "--memory=" + (inference ? "6g" : "3g"),
    "--ulimit",
    "nofile=2048:2048",
    "--ulimit",
    "fsize=536870912:536870912",
    "--ulimit",
    "cpu=600:610",
    "--tmpfs",
    "/tmp:rw,exec,nosuid,nodev,size=1536m,mode=1777",
    "--env",
    "HOME=/tmp",
    ...["http_proxy", "https_proxy", "all_proxy", "no_proxy"].flatMap((k) => [
      "-e",
      k + "=",
      "-e",
      k.toUpperCase() + "=",
    ]),
  ];
}
export function mount(host: string, path: string, writable = false) {
  ensure(!/[,\n]/.test(host), "Invalid mount");
  return [
    "--mount",
    `type=bind,src=${host},dst=${path}${writable ? "" : ",readonly"}`,
  ];
}
export async function stop(name: string) {
  const result = await docker(["rm", "-f", name], AbortSignal.timeout(15000));
  ensure(
    result.code === 0 || /No such container/i.test(result.log),
    "Container cleanup failed: " + name,
  );
}
export async function isolated(
  image: string,
  options: string[],
  cmd: string[],
  signal: AbortSignal,
  postgres = false,
) {
  const name = "genie-" + randomUUID();
  try {
    const args = isolation(name);
    if (postgres) args[args.indexOf("--user=1000:1000")] = "--user=65534:65534";
    return await docker([...args, ...options, image, ...cmd], signal);
  } catch (e) {
    await stop(name);
    throw e;
  }
}

// Native codecs and renderers only see system libraries and this disposable job.
export async function native(
  tool: "ffmpeg" | "ffprobe" | "inkscape" | "blender" | "python3",
  dir: string,
  args: string[],
  outer: AbortSignal,
  script?: string,
) {
  const signal = AbortSignal.any([outer, AbortSignal.timeout(600000)]);
  signal.throwIfAborted();
  const flags =
    "--unshare-all --die-with-parent --new-session --ro-bind /usr /usr --ro-bind /etc/alternatives /etc/alternatives --ro-bind /etc/fonts /etc/fonts --ro-bind /etc/ld.so.cache /etc/ld.so.cache --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 --dev /dev --proc /proc --tmpfs /tmp --clearenv --setenv HOME /tmp --setenv PATH /usr/bin:/bin".split(
      " ",
    );
  flags.push(
    "--setenv",
    "LC_ALL",
    "C.UTF-8",
    "--setenv",
    "OPENBLAS_NUM_THREADS",
    "1",
    "--bind",
    dir,
    "/work",
    "--chdir",
    "/work",
  );
  if (script) flags.push("--ro-bind", script, "/render.py");
  return new Promise<string>((resolve, reject) => {
    const proc = spawn(
      "/usr/bin/bwrap",
      [
        ...flags,
        "/usr/bin/prlimit",
        "--cpu=900",
        "--as=8589934592",
        "--nofile=512",
        "--fsize=268435456",
        "--",
        "/usr/bin/" + tool,
        ...args,
      ],
      {
        signal,
        killSignal: "SIGKILL",
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
      },
    );
    let stdout = "",
      stderr = "";
    proc.stdout.on("data", (data) => {
      stdout += data;
      if (stdout.length > 2000000) proc.kill("SIGKILL");
    });
    proc.stderr.on("data", (data) => {
      stderr = (stderr + data).slice(-2048);
    });
    proc.once("error", reject);
    proc.once("close", (code) =>
      code === 0
        ? resolve(stdout)
        : reject(Error(tool + " failed " + (stderr || stdout.slice(-800)))),
    );
  });
}
