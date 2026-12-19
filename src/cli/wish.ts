import { type Command } from "commander";
import { basename } from "node:path";
import { local, readBounded, ensure } from "../domain/fs.js";
import { approveWish, maxBytes } from "../wishes/approval.js";
import { executeWish, status } from "../wishes/index.js";
import { dispatch } from "../commands/index.js";
import { studio } from "../studio/server.js";

export function wishCli(
  cli: Command,
  control: AbortController,
  print: (data: unknown) => void,
) {
  type Options = {
    approve: true;
    file?: string[];
    recipe?: string;
    game?: string;
    skill?: string;
    mode?: string;
    seconds?: number;
    tokens?: number;
    model?: string;
    prepareOnly?: boolean;
    definition?: string;
  };
  async function launch(text: string, o: Options, create?: string) {
    const load = (path?: string) =>
      path
        ? JSON.parse(readBounded(local(path), 1000000).toString())
        : undefined;
    let size = 0;
    ensure(o.approve, "Approval required");
    const files = (o.file ?? []).map((path) => {
      ensure(
        !/^(?:\.genie|\.git|models|node_modules|output)(?:\/|$)/i.test(path),
        "Reserved input root",
      );
      const bytes = readBounded(local(path), maxBytes - size);
      size += bytes.length;
      return { name: basename(path), bytes };
    });
    const w = approveWish(
      {
        approved: true,
        text,
        create,
        mode: o.mode,
        seconds: o.seconds,
        tokens: o.tokens,
        model: o.model,
        recipe: load(o.recipe),
        game: load(o.game),
        skill: o.skill,
        definition: load(o.definition),
      },
      files,
    );
    print(
      o.prepareOnly
        ? w
        : await executeWish(w.id, control.signal, (state) => {
            if (!cli.opts().json) console.error(state.id, state.stage);
          }),
    );
  }
  const approval = (command: Command) =>
    command
      .requiredOption(
        "--approve",
        "I authorize this exact request and all attached files for use with the configured provider",
      )
      .option("--prepare-only", "Save approval for later execution")
      .option("--file <paths...>", "Attach local files in asset order")
      .option("--tokens <tokens>", "Lower token usage limit", Number)
      .option("--model <name>", "Installed GGUF filename in models/")
      .option("--seconds <seconds>", "Lower the runtime budget", Number);
  approval(cli.command("wish <text>").description("Make a local wish"))
    .option(
      "--mode <mode>",
      "auto, software, editor, graphic, scene, video, audio or data",
    )
    .option(
      "--game <json>",
      "Build a standalone maze from a game configuration",
    )
    .option("--recipe <json>", "A versioned creative project")
    .option("--skill <ref>", "Use a verified skill version")
    .action((text, o) => launch(text, o));
  cli
    .command("wish-resume")
    .requiredOption("--run <uuid>")
    .action(async (o) => print(await executeWish(o.run, control.signal)));
  const skills = cli.command("skills");
  skills
    .command("list")
    .action(async () =>
      print(await dispatch("skills_list", {}, control.signal)),
    );
  skills
    .command("verify <skill>")
    .action(async (skill) =>
      print(await dispatch("skills_verify", { skill }, control.signal)),
    );
  approval(skills.command("create <name> <description>"))
    .option("--definition <json>", "Approved steps and fixtures")
    .action((name, text, o) => launch(text, o, name));
  for (const name of ["serve", "preview"]) {
    const command = cli
      .command(name)
      .option("--port <port>", "Listening port (default PORT or 4317)", Number);
    if (name === "preview") command.requiredOption("--run <uuid>");
    command.action(async (o) => {
      if (o.run) status(o.run);
      console.log(await studio(o.port, control.signal, o.run));
    });
  }
}
