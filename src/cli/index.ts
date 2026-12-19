#!/usr/bin/env node
import { analyzeLab, toolStatus } from "../lab/index.js";
import { basename } from "node:path";
import { wishCli } from "./wish.js";
import { Command } from "commander";
import { approveRequest } from "../authorization/request.js";
import { authorize } from "../authorization/index.js";
import { initialConfig, local, readBounded } from "../domain/fs.js";
import { runId } from "../domain/types.js";
import { contracts, type Command as Name } from "../contracts/index.js";
import { dispatch } from "../commands/index.js";
import { prepare } from "../commands/runtime.js";
import { serve } from "../mcp/index.js";
import { message } from "../orchestration/index.js";
import { chat } from "../inference/chat.js";
const control = new AbortController();
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => control.abort());
const cli = new Command()
  .name("genie")
  .description("Local clean-room engineering agent")
  .version("2.0.0")
  .option("--json", "compact JSON output");
function print(data: unknown) {
  console.log(JSON.stringify(data, null, cli.opts().json ? 0 : 2));
}
cli
  .command("tools")
  .command("doctor")
  .action(() => print(toolStatus()));
cli
  .command("lab")
  .command("analyze <mode> <file>")
  .requiredOption("--approve")
  .action(async (mode, file, options) => {
    print(
      await analyzeLab(
        { mode, approved: options.approve },
        [{ name: basename(file), bytes: readBounded(local(file)) }],
        control.signal,
      ),
    );
  });
cli
  .command("runtime")
  .command("monitor")
  .option("--dotnet <pid>")
  .option("--android <package>")
  .requiredOption("--approve")
  .action(async (options) => {
    if (!!options.dotnet === !!options.android)
      throw Error("Select one target");
    print(
      await analyzeLab(
        {
          mode: options.dotnet ? "dotnet-live" : "android-live",
          approved: options.approve,
          target: options.dotnet ?? options.android,
        },
        [],
        control.signal,
        (line) => console.error(line),
      ),
    );
  });
cli
  .command("chat <text>")
  .description("Ask the configured model or draft an advisory plan")
  .option("--plan")
  .action(async (text, options) =>
    print(await chat({ text, plan: options.plan }, control.signal)),
  );
cli
  .command("ask <prompt>")
  .description(
    "Build from an operator-authored text request. Use - to read stdin",
  )
  .requiredOption(
    "--approve",
    "I own and approve only the supplied prompt for implementation with the configured provider",
  )
  .option("--plan-only", "Stop after creating a module plan")
  .action(async (text: string, options: { planOnly?: boolean }) => {
    if (text === "-") {
      text = "";
      process.stdin.setEncoding("utf8");
      for await (const chunk of process.stdin) {
        text += chunk;
        if (Buffer.byteLength(text) > 65536)
          throw Error("Request exceeds 64 KiB");
      }
    }
    const manifest = approveRequest(text);
    const report = (s: { id: string; stage: string }) => {
      if (!cli.opts().json) console.error(s.id, s.stage);
    };
    if (options.planOnly) {
      const state = await dispatch(
        "analyze",
        { manifest },
        control.signal,
        false,
        report,
      );
      if (!("id" in state)) throw Error("Missing run ID");
      print(
        await dispatch(
          "plan",
          { run: state.id },
          control.signal,
          false,
          report,
        ),
      );
    } else
      print(await dispatch("run", { manifest }, control.signal, false, report));
  });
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
  .option(
    "--builder-run <uuid>",
    "Restrict this server to implementation work on one planned run",
  )
  .action((a) =>
    serve(control, a.builderRun ? runId.parse(a.builderRun) : undefined),
  );
for (const name of Object.keys(contracts) as Name[]) {
  if (name === "wish" || name.startsWith("skills_")) continue;
  const cmd = cli
    .command(name === "create_spec" ? "spec" : name.replaceAll("_", "-"))
    .description(contracts[name].description);
  if ("manifest" in contracts[name].input.shape)
    cmd.requiredOption("--manifest <path>");
  if ("run" in contracts[name].input.shape) cmd.requiredOption("--run <uuid>");
  if (name === "assist") cmd.requiredOption("--text <prompt>").option("--plan");
  if (name === "compare_runs") cmd.requiredOption("--baseline <uuid>");
  if (name === "task")
    cmd.option("--module <index>", "zero-based module index", Number);
  if (name === "submit")
    cmd.requiredOption("--changes <path>", "JSON with module, base and files");
  if (name === "search_evidence") cmd.requiredOption("--query <terms>");
  if (name === "get_relationships") cmd.option("--node <id>");
  if ("offset" in contracts[name].input.shape)
    cmd
      .option("--offset <index>", "page offset", Number)
      .option("--limit <count>", "page size", Number);
  cmd.action(async (args) => {
    const input =
      name === "submit"
        ? {
            ...JSON.parse(
              readBounded(local(args.changes), 1_000_000).toString(),
            ),
            run: args.run,
          }
        : args;
    const result = await dispatch(name, input, control.signal, false, (s) => {
      if (!cli.opts().json) console.error(s.id, s.stage, s.status);
    });
    print(result);
    if ("ready" in result && !result.ready) process.exitCode = 2;
  });
}
wishCli(cli, control, print);
try {
  await cli.parseAsync();
} catch (e) {
  console.error(JSON.stringify({ error: message(e) }));
  process.exitCode = control.signal.aborted ? 130 : 1;
}
