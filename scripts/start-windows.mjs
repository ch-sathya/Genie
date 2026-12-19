import { spawn } from "node:child_process";
import { join } from "node:path";
import { studio } from "../dist/studio/server.js";

const control = new AbortController();
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => control.abort());
const initial = process.argv[2] || undefined;
if (initial && !/^[a-f0-9-]{36}$/.test(initial)) throw Error("Invalid wish ID");
const url = await studio(0, control.signal, initial);
console.log("Genie Studio is running. Press Ctrl+C in this window to stop it.");
console.log("Private link for this session", url);
if (process.platform === "win32") {
  const launch = spawn(join(process.env.SystemRoot, "explorer.exe"), [url], {
    shell: false,
    windowsHide: true,
    stdio: "ignore",
  });
  launch.on("error", () =>
    console.error("Open the private link above in your browser."),
  );
}
