import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  renameSync,
  createReadStream,
  mkdtempSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
if (process.platform !== "win32" || process.arch !== "x64")
  throw Error("Requires Windows x64");
const base = resolve(".tools"),
  cache = resolve(".cache/downloads");
for (const dir of [base, cache]) mkdirSync(dir, { recursive: true });
const gh = "https://github.com/";
const tools = [
  [
    "android-build",
    "https://dl.google.com/android/repository/build-tools_r36_windows.zip",
    "f16ccffd34de8790dede813a6c7d8e2c11a27b50",
  ],
  [
    "android-api",
    "https://dl.google.com/android/repository/platform-36_r02.zip",
    "2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576",
  ],
  [
    "adb",
    "https://dl.google.com/android/repository/platform-tools_r37.0.4-win.zip",
    "1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8",
  ],
  [
    "java",
    gh +
      "adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jdk_x64_windows_hotspot_25.0.5.1_2.zip",
    "849d380ab0a64d9098e7d3a2de28beb73841c3b255c8284f019ccd8748c5eb5b",
  ],
  [
    "jadx",
    gh + "skylot/jadx/releases/download/v1.5.7/jadx-1.5.7.zip",
    "1755e4242ade71a077438723689f404079592ec7764a3a0572f98fef94ebcbf3",
  ],
  [
    "sdk",
    "https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-win-x64.zip",
    "0f6f74b00a3a610520f722ae54ef00fdd5039df797eae23f42ed705a0d7d156759ca4aedbf888f5039d60d75e9a547e330e03e3f73a567a06c519fb09237c282",
  ],
  [
    "ghidra",
    gh +
      "NationalSecurityAgency/ghidra/releases/download/Ghidra_12.2_build/ghidra_12.2_PUBLIC_20261016.zip",
    "2c2cd776db3c1f6a097ba418922378ac3649cadd5e844a6f5f088ae628a7be67",
  ],
];
function run(exe, args) {
  const r = spawnSync(exe, args, { stdio: "inherit", windowsHide: true });
  if (r.status !== 0) throw Error(exe + " failed");
}
for (const [id, url, digest] of tools) {
  if (process.argv[2] && process.argv[2] !== id) continue;
  try {
    const dest = join(base, id),
      zip = join(cache, id + "-" + digest.slice(0, 12) + ".zip");
    if (!existsSync(dest)) {
      console.log("Installing", id);
      if (!existsSync(zip))
        run("curl.exe", [
          "-fsSL",
          "--proto",
          "=https",
          "--retry",
          "2",
          "--max-time",
          "900",
          "-o",
          zip + ".part",
          url,
        ]);
      const file = existsSync(zip) ? zip : zip + ".part";
      const hash = createHash(
        { 40: "sha1", 64: "sha256", 128: "sha512" }[digest.length],
      );
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      if (hash.digest("hex") !== digest) throw Error(id + " checksum mismatch");
      if (file !== zip) renameSync(file, zip);
      const temp = mkdtempSync(join(base, id + "-"));
      run("tar.exe", ["-xf", zip, "-C", temp]);
      renameSync(temp, dest);
    }
    if (id === "sdk") {
      Object.assign(process.env, {
        DOTNET_ROOT: dest,
        DOTNET_CLI_HOME: base,
        DOTNET_CLI_TELEMETRY_OPTOUT: "1",
        NUGET_PACKAGES: join(base, "packages"),
        DOTNET_NOLOGO: "1",
      });
      for (const [name, v] of [
        ["ilspycmd", "11.3.0.10298"],
        ["dotnet-counters", "10.0.750501"],
      ]) {
        const dir = join(base, "bin");
        if (
          !existsSync(join(dir, name + (name === "ilspycmd" ? ".cmd" : ".exe")))
        )
          run(join(dest, "dotnet.exe"), [
            "tool",
            "install",
            name,
            "--version",
            v,
            "--tool-path",
            dir,
            "--source",
            "https://api.nuget.org/v3/index.json",
          ]);
      }
    }
    console.log(id, "ready");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
