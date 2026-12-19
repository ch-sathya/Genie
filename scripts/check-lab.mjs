import { analyzeLab, toolStatus } from "../dist/lab/index.js";
import { spawn, execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
const dir = resolve(".cache/lab-fixtures"),
  sdk = resolve(".tools/sdk"),
  java = resolve(".tools/java/jdk-25.0.5.1+2/bin"),
  dotnet = join(sdk, "dotnet.exe");
const env = {
  ...process.env,
  DOTNET_ROOT: sdk,
  DOTNET_CLI_HOME: resolve(".tools"),
  DOTNET_NOLOGO: "1",
  DOTNET_CLI_TELEMETRY_OPTOUT: "1",
};
const opts = { cwd: dir, env, windowsHide: true };
mkdirSync(dir, { recursive: true });
console.log(toolStatus());
function file(name, data) {
  writeFileSync(join(dir, name), data);
}
file(
  "Demo.java",
  "public class Demo { public int triple(int x){return x*3;} }",
);
execFileSync(join(java, "javac.exe"), ["--release", "11", "Demo.java"], opts);
execFileSync(join(java, "jar.exe"), ["cf", "demo.jar", "Demo.class"], opts);
const build = resolve(".tools/android-build/android-16"),
  platform = resolve(".tools/android-api/android-36/android.jar");
file(
  "AndroidManifest.xml",
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.example.geniefixture"><uses-permission android:name="android.permission.CAMERA"/><application android:label="Genie Fixture" android:debuggable="true"/></manifest>',
);
execFileSync(
  join(java, "java.exe"),
  [
    "-Xmx384m",
    "-cp",
    join(build, "lib/d8.jar"),
    "com.android.tools.r8.D8",
    "--lib",
    platform,
    "--min-api",
    "26",
    "--output",
    dir,
    "demo.jar",
  ],
  opts,
);
execFileSync(
  join(build, "aapt2.exe"),
  [
    "link",
    "-I",
    platform,
    "--manifest",
    "AndroidManifest.xml",
    "-o",
    "demo.apk",
  ],
  opts,
);
execFileSync(join(java, "jar.exe"), ["uf", "demo.apk", "classes.dex"], opts);
file(
  "Demo.csproj",
  '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><NuGetAudit>false</NuGetAudit></PropertyGroup></Project>',
);
file(
  "Program.cs",
  "class Demo { static int Triple(int n)=>3*n; static void Main(){System.Console.WriteLine(Triple(3));System.Threading.Thread.Sleep(60000);} }",
);
execFileSync(dotnet, ["build", "Demo.csproj", "--disable-build-servers"], opts);
const fw = Buffer.alloc(96);
fw.writeUInt32LE(96, 32);
fw.write("_FVH", 40);
fw.writeUInt16LE(56, 48);
fw.writeUInt16LE(
  -Array.from({ length: 28 }, (_, i) => fw.readUInt16LE(i * 2)).reduce(
    (a, b) => a + b,
  ) & 65535,
  50,
);
fw[76] = 24;
file("demo.fd", fw);
for (const [mode, name, match] of [
  ["firmware", "demo.fd", /FFS component/],
  ["android", "demo.jar", /triple/],
  ["android", "demo.apk", /android.permission.CAMERA/],
  ["android", "classes.dex", /triple/],
  ["dotnet", "bin/Debug/net10.0/Demo.dll", /Triple/],
  ["dotnet-live", "", /runtime|memory|cpu/i],
  ["native", "bin/Debug/net10.0/Demo.exe", /Function /],
]) {
  if (process.argv[2] && process.argv[2] !== mode) continue;
  let child;
  try {
    if (!name) {
      child = spawn(dotnet, ["bin/Debug/net10.0/Demo.dll"], opts);
      await delay(1500);
    }
    const result = await analyzeLab(
      { mode, approved: true, target: child ? String(child.pid) : "" },
      name ? [{ name, bytes: readFileSync(join(dir, name)) }] : [],
      AbortSignal.timeout(180000),
    );
    const text = result.observations.map((o) => o.text).join("\n");
    console.log(mode, text.length, text.slice(0, 165));
    assert.match(text, match);
    if (name === "demo.apk") assert.match(text, /triple/);
    if (mode === "dotnet-live") assert.match(text, /working[. _-]?set/i);
  } catch (e) {
    console.error(mode, String(e).slice(0, 900));
    process.exitCode = 1;
  } finally {
    child?.kill();
  }
}
