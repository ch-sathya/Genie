import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, extname, relative } from "node:path";
import { freemem } from "node:os";
import { z } from "zod";
import { local, home, ensure, hash, privateFile } from "../domain/fs.js";
import { redact } from "../analysis/index.js";
import { acquire } from "../checkpoints/index.js";

const tools = join(home, ".tools"),
  java = join(tools, "java", "jdk-25.0.5.1+2", "bin", "java.exe"),
  gh = join(tools, "ghidra", "ghidra_12.2_PUBLIC"),
  jar = join(tools, "jadx", "lib", "jadx-1.5.7-all.jar"),
  adb = join(tools, "adb", "platform-tools", "adb.exe"),
  sdk = join(tools, "sdk"),
  ilspy = join(
    tools,
    "bin/.store/ilspycmd/11.3.0.10298/ilspycmd.win-x64/11.3.0.10298/tools/any/win-x64/ilspycmd.exe",
  ),
  counters = join(tools, "bin", "dotnet-counters.exe"),
  bridges = join(home, "bridges");
export const mode = z.enum([
  "native",
  "android",
  "dotnet",
  "firmware",
  "android-live",
  "dotnet-live",
  "trace",
]);
export const request = z.strictObject({
  mode,
  approved: z.literal(true),
  target: z.string().max(128).default(""),
});
type Input = { name: string; bytes: Buffer };
const py = process.platform === "win32" ? "python.exe" : "python3";
export function toolStatus() {
  return {
    freeMiB: Math.round(freemem() / 1048576),
    available: {
      native:
        existsSync(java) &&
        existsSync(join(gh, "support", "analyzeHeadless.bat")),
      android: existsSync(java) && existsSync(jar),
      dotnet: existsSync(ilspy),
      firmware:
        existsSync(join(bridges, "firmware.py")) &&
        (process.env.PATH ?? "")
          .split(process.platform === "win32" ? ";" : ":")
          .some((p) => existsSync(join(p, py))),
      "android-live": existsSync(adb),
      "dotnet-live": existsSync(counters),
      trace: true,
    },
  };
}
export function validateTarget(kind: z.infer<typeof mode>, target: string) {
  if (kind === "android-live")
    ensure(
      /^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/.test(target),
      "Enter an Android debug package",
    );
  else if (kind === "dotnet-live")
    ensure(/^[1-9]\d{0,8}$/.test(target), "Enter a running .NET process ID");
  else ensure(!target, "Unexpected target");
}
const extensions = {
  native: [".exe", ".dll", ".elf", ".so", ".dylib", ".bin", ""],
  android: [".apk", ".dex", ".jar", ".aar", ".class"],
  dotnet: [".exe", ".dll"],
  firmware: [".bin", ".rom", ".fd", ".img", ".efi"],
  trace: [".jsonl", ".log", ".trace", ".csv", ".json"],
};
export async function analyzeLab(
  raw: unknown,
  files: Input[],
  outer: AbortSignal,
  progress: (line: string) => void = () => {},
) {
  const { mode: kind, target } = request.parse(raw);
  validateTarget(kind, target);
  const live = kind.endsWith("-live");
  ensure(
    files.length === (live ? 0 : 1),
    "Select one input for static analysis or a live target",
  );
  const file = files[0],
    ext = extname(file?.name ?? "").toLowerCase();
  if (kind !== "android-live" && kind !== "dotnet-live") {
    ensure(
      file &&
        file.bytes.length > 0 &&
        file.bytes.length <= 16 * 1024 * 1024 &&
        extensions[kind].includes(ext),
      "Unsupported or empty input. Limit 16 MiB.",
    );
  }
  ensure(
    toolStatus().available[kind],
    "Provider unavailable. Run npm run tools:install and check Tool manager.",
  );
  const base = privateFile("lab");
  mkdirSync(base, { recursive: true });
  const release = acquire(privateFile("lab/job.lock"));
  const signal = AbortSignal.any([outer, AbortSignal.timeout(240000)]);
  let dir = "";
  try {
    dir = mkdtempSync(
      kind === "native" ? local("GenieLabTemp-") : join(base, "job-"),
    );
    const input = join(dir, "sample" + ext),
      out = join(dir, "result");
    if (file) writeFileSync(input, file.bytes);
    async function run(cmd: string, args: string[], stream = false) {
      signal.throwIfAborted();
      return new Promise<string>((resolve, reject) => {
        const child = spawn(cmd, args, {
          cwd: dir,
          windowsHide: true,
          env: {
            ...process.env,
            DOTNET_ROOT: sdk,
            DOTNET_CLI_TELEMETRY_OPTOUT: "1",
            DOTNET_CLI_HOME: tools,
            JAVA_HOME: join(java, "..", ".."),
          },
        });
        let data = "",
          error = "",
          overflow = false;
        const stop = () => {
          if (!child.pid) return;
          if (process.platform === "win32")
            spawn(
              join(
                process.env.SystemRoot ?? "C:\\Windows",
                "System32",
                "taskkill.exe",
              ),
              ["/pid", String(child.pid), "/t", "/f"],
              { windowsHide: true, stdio: "ignore" },
            ).on("error", () => child.kill());
          else child.kill();
        };
        signal.addEventListener("abort", stop, { once: true });
        child.stdout.setEncoding("utf8").on("data", (s: string) => {
          if (overflow) return;
          data += s;
          if (
            kind === "native" &&
            /ANALYZING|REPORT:|IMPORTING|SCRIPT:/.test(s)
          )
            progress(
              "Ghidra / " +
                (s.match(/ANALYZING|REPORT:|IMPORTING|SCRIPT:/)?.[0] ??
                  "analysis"),
            );
          if (stream) progress(redact(s.slice(-1500)));
          if (data.length > 2000000) {
            overflow = true;
            stop();
          }
        });
        child.stderr.setEncoding("utf8").on("data", (s: string) => {
          error = (error + s).slice(-2000);
        });
        child.on("error", reject);
        child.on("close", (code) => {
          signal.removeEventListener("abort", stop);
          if (signal.aborted || overflow)
            reject(
              Error(
                overflow ? "Output limit reached" : "Cancelled or timed out",
              ),
            );
          else if (code !== 0)
            reject(
              Error(
                redact(
                  (error + "\n" + data + "\nProvider failed " + code).slice(
                    -1000,
                  ),
                ),
              ),
            );
          else resolve(data);
        });
      });
    }
    signal.throwIfAborted();
    progress("Starting " + kind);
    let text = "";
    if (kind === "firmware")
      text = await run(py, ["-I", join(bridges, "firmware.py"), input]);
    if (kind === "trace") text = file!.bytes.toString("utf8");
    if (kind === "dotnet")
      text = await run(ilspy, ["--disable-updatecheck", input]);
    if (kind === "android") {
      await run(java, [
        "-Xmx768m",
        "-cp",
        jar,
        "jadx.cli.JadxCLI",
        "-j",
        "1",
        "-d",
        out,
        input,
      ]);
      const snippets: string[] = [];
      let left = 160000;
      function collect(path: string, depth: number) {
        if (depth > 24) return;
        for (const item of readdirSync(path, { withFileTypes: true })) {
          if (left <= 0 || snippets.length >= 200) return;
          const full = join(path, item.name);
          if (item.isDirectory()) collect(full, depth + 1);
          else if (
            item.isFile() &&
            /\.(java|xml)$/.test(item.name) &&
            statSync(full).size <= 1024 * 1024
          ) {
            const s =
              relative(out, full) +
              "\n" +
              readFileSync(full, "utf8").slice(0, Math.min(12000, left));
            snippets.push(s);
            left -= s.length;
          }
        }
      }
      collect(out, 0);
      text = snippets.join("\n");
    }
    if (kind === "native") {
      const report = join(dir, "report.txt");
      await run(java, [
        "-Xmx1200m",
        "-Djava.system.class.loader=ghidra.GhidraClassLoader",
        "--enable-native-access=ALL-UNNAMED",
        "-Djavax.xml.accessExternalDTD=",
        "-Djavax.xml.accessExternalSchema=",
        "-Djavax.xml.accessExternalStylesheet=",
        "-XX:ActiveProcessorCount=2",
        "-Djava.awt.headless=true",
        "-Duser.home=" + dir,
        "-cp",
        join(gh, "Ghidra", "Framework", "Utility", "lib", "Utility.jar"),
        "ghidra.Ghidra",
        "ghidra.app.util.headless.AnalyzeHeadless",
        dir,
        "Review",
        "-import",
        input,
        "-scriptPath",
        bridges,
        "-postScript",
        "GenieReport.java",
        report,
        "-analysisTimeoutPerFile",
        "90",
        "-max-cpu",
        "2",
        "-deleteProject",
      ]);
      ensure(existsSync(report), "Ghidra did not generate a report");
      text = readFileSync(report, "utf8");
    }
    if (kind === "dotnet-live") {
      const list = await run(counters, ["ps"]);
      ensure(
        list
          .split(/\r?\n/)
          .some((line) => line.trim().split(/\s/)[0] === target),
        "Select an accessible .NET application",
      );
      const csv = join(dir, "metrics.csv");
      await run(
        counters,
        [
          "collect",
          "--format",
          "csv",
          "--output",
          csv,
          "--process-id",
          target,
          "--counters",
          "System.Runtime",
          "--refresh-interval",
          "2",
          "--duration",
          "00:00:10",
        ],
        true,
      );
      text = readFileSync(csv, "utf8");
    }
    if (kind === "android-live") {
      const devices = await run(adb, ["devices"]);
      ensure(
        devices.split(/\r?\n/).filter((line) => /\sdevice$/.test(line))
          .length === 1,
        "Connect exactly one authorized Android device",
      );
      const info = await run(adb, ["shell", "dumpsys", "package", target]);
      ensure(
        info.includes("Package [" + target + "]") &&
          /\bDEBUGGABLE\b/.test(info),
        "Select your debuggable package",
      );
      const pid = (await run(adb, ["shell", "pidof", "-s", target])).trim();
      ensure(/^\d+$/.test(pid), "Start your app first");
      for (let i = 0; i < 5; i++) {
        if (i) await new Promise((r) => setTimeout(r, 2000));
        ensure(
          (await run(adb, ["shell", "pidof", "-s", target])).trim() === pid,
          "App restarted",
        );
        const sample = await run(adb, ["shell", "dumpsys", "meminfo", pid]);
        const line = sample
          .split("\n")
          .filter((x) => /TOTAL|Java Heap|Native Heap/.test(x))
          .join("\n");
        progress(line);
        text += line + "\n";
      }
      text += await run(adb, ["logcat", "-d", "-t", "100", "--pid=" + pid]);
    }
    ensure(text.trim(), "Provider returned no evidence");
    const observations = (
      kind === "firmware" ? text : redact(text.slice(0, 160000))
    )
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .slice(0, 1500)
      .map((s, i) => ({ id: "E" + (i + 1), text: s.slice(0, 2048) }));
    return {
      kind,
      source: file ? hash(file.bytes) : target,
      observations,
      limitations:
        "Bounded preview. Decompiled code and signature matches are estimates. Live data is a short sample.",
    };
  } finally {
    try {
      if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } finally {
      release();
    }
  }
}
