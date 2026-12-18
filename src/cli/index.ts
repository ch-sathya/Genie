#!/usr/bin/env node
import { Command } from "commander";
import { authorize } from "../authorization/index.js";
import { initialConfig } from "../domain/fs.js";
import { contracts, type Command as Name } from "../contracts/index.js";
import { dispatch } from "../commands/index.js";
import { prepare } from "../commands/runtime.js";
import { serve } from "../mcp/index.js";
import { message } from "../orchestration/index.js";
const control = new AbortController();
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => control.abort());
const cli = new Command()
  .name("genie")
  .description("Local clean-room engineering agent")
  .version("0.1.0")
  .option("--json", "compact JSON output");
function print(data: unknown) {
  console.log(JSON.stringify(data, null, cli.opts().json ? 0 : 2));
}
cli
  .command("init")
  .description("Initialize configuration in this directory")
  .action(() => {
    initialConfig();
    print({ config: "genie.config.json" });
  });
cli
  .command("prepare")
  .description("Build offline toolchains and download advisory databases")
  .action(async () => print(await prepare(control.signal)));
cli
  .command("authorize")
  .description("Approve the exact files listed in a manifest")
  .requiredOption("--manifest <path>")
  .requiredOption(
    "--approve",
    "I attest that these inputs are authorized for local analysis and independent implementation",
  )
  .action((a) => print(authorize(a.manifest)));
cli
  .command("mcp")
  .description("Run MCP on stdio")
  .action(() => serve(control));
for (const name of Object.keys(contracts) as Name[]) {
  const cmd = cli
    .command(name === "create_spec" ? "spec" : name.replaceAll("_", "-"))
    .description(contracts[name].description);
  if ("manifest" in contracts[name].input.shape)
    cmd.requiredOption("--manifest <path>");
  if ("run" in contracts[name].input.shape) cmd.requiredOption("--run <uuid>");
  if (name === "get_evidence")
    cmd
      .option("--offset <index>", "page offset", Number)
      .option("--limit <count>", "page size", Number);
  cmd.action(async (args) => {
    const result = await dispatch(name, args, control.signal, false, (s) => {
      if (!cli.opts().json) console.error(s.id, s.stage, s.status);
    });
    print(result);
    if ("ready" in result && !result.ready) process.exitCode = 2;
  });
}
try {
  await cli.parseAsync();
} catch (e) {
  console.error(JSON.stringify({ error: message(e) }));
  process.exitCode = control.signal.aborted ? 130 : 1;
}
