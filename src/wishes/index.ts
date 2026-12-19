import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  atomic,
  ensure,
  hash,
  home,
  json,
  local,
  privateFile,
  readBounded,
  safe,
  save,
} from "../domain/fs.js";
import { type State, type Model, runId } from "../domain/types.js";
import { begin, message, run } from "../orchestration/index.js";
import { acquire } from "../checkpoints/index.js";
import { configuredModel } from "../inference/index.js";
import { restricted, cleanTerms } from "../branding/index.js";
import {
  applySkill,
  design,
  loadSkill,
  register,
  Rows,
  skills,
  SkillName,
  SkillRef,
} from "../skills/index.js";
import { lionPrompt, seatedLion } from "../media/lion.js";
import {
  Graphic,
  SceneDraft,
  Timeline,
  AudioMix,
  Recipe,
} from "../media/types.js";
import { render, limit } from "../media/index.js";
import { inspect } from "../media/mix.js";
import { job, validated } from "./approval.js";
import { Wish, Mode, bundledSnake } from "./types.js";
import { buildGame, example } from "../games/index.js";
import { archive, packageEditor } from "./package.js";

export const status = (id: string) => {
  const w = Wish.parse(json(job(id)));
  ensure(w.id === id, "Wish identity mismatch");
  return w;
};
export function history(count = 100) {
  const dir = privateFile("wishes");
  return (existsSync(dir) ? readdirSync(dir) : [])
    .filter((id) => runId.safeParse(id).success && existsSync(job(id)))
    .map(status)
    .sort((a, b) => b.created.localeCompare(a.created))
    .slice(0, count);
}
export function cancelWish(id: string) {
  ensure(status(id).status === "running", "No active wish");
  atomic(job(id, "stop"), "cancel");
  return { id, cancellationRequested: true };
}
export function artifact(id: string, file: string) {
  const w = status(id),
    item = w.artifacts.find((a) => a.name === file);
  ensure(w.status === "completed" && item, "Unknown artifact");
  const path = local("output/wish-" + id + "/" + file);
  ensure(
    hash(readBounded(path, limit)) === item.sha256,
    "Artifact checksum failed",
  );
  return path;
}
export async function executeWish(
  id: string,
  outer: AbortSignal,
  progress?: (w: Wish) => void,
  modelOverride?: Model,
) {
  const w = status(id);
  if (w.status === "completed") return w;
  const release = acquire(job(id, "owner"));
  const stop = new AbortController(),
    timer = setInterval(() => {
      if (existsSync(job(id, "stop"))) stop.abort();
    }, 200);
  const work = job(id, "work"),
    dest = "output/wish-" + id;
  let tick = performance.now();
  function step(stage: string) {
    const now = performance.now();
    w.elapsedMs += Math.ceil(now - tick);
    tick = now;
    if (w.stage !== stage) w.steps.push(stage);
    w.stage = stage;
    save(job(id), w);
    progress?.(w);
  }
  try {
    w.status = "running";
    delete w.error;
    step("Checking approval");
    const {
      config: c,
      request: r,
      files,
      software,
      items,
      mode: approvedMode,
    } = validated(id);
    // Recover a crash between the atomic directory rename and the last checkpoint.
    if (existsSync(local(dest))) {
      ensure(
        w.artifacts.length &&
          w.artifacts.every(
            (a) =>
              hash(readBounded(local(dest + "/" + a.name), limit)) === a.sha256,
          ),
        "Unrecognized delivery directory",
      );
      w.output ??= dest;
      w.status = "completed";
      step("Delivered");
      return w;
    }
    if (!w.run) w.mode = approvedMode;
    c.budgets.maxTokens = Math.min(c.budgets.maxTokens, r.tokens ?? Infinity);
    if (r.model) c.inference.modelPath = "models/" + r.model;
    const remaining =
      Math.min(c.budgets.maxRuntimeSeconds, r.seconds ?? Infinity) * 1000 -
      w.elapsedMs;
    ensure(remaining > 0, "Wish runtime budget exhausted");
    const signal = AbortSignal.any([
      outer,
      stop.signal,
      AbortSignal.timeout(remaining),
    ]);
    signal.throwIfAborted();
    const state: State = {
      id,
      manifest: "",
      approval: "",
      stage: "created",
      status: "running",
      attempts: 0,
      tokens: w.tokens,
      elapsedMs: 0,
      revision: 0,
      checks: [],
    };
    const model =
      modelOverride ??
      configuredModel(c, state, signal, () => {
        w.tokens = state.tokens;
        step(w.stage);
      });
    const text = cleanTerms(r.text, c.branding.forbiddenTerms);
    let ref = r.skill,
      name = r.create;
    const game =
      r.game ??
      (!w.run &&
      r.mode === "auto" &&
      !files.length &&
      !r.skill &&
      !r.create &&
      !r.recipe &&
      /^(?:(?:make|create|build|play)\s+)?(?:a\s+)?(?:simple\s+)?(?:maze\s+)?game[.!?]*$/i.test(
        text.trim(),
      )
        ? example
        : undefined);
    const preset = !w.run && bundledSnake(r, files.length);
    if (preset || game) w.mode = "software";
    if (w.mode === "auto") {
      step("Matching local capabilities");
      const choice = await model.ask(
        "Select only the mode. Games and apps are software. Use data only for JSON row transforms. Use auto if unsupported.",
        { text, files: files.map((f) => f.name) },
        z.object({ mode: Mode }),
      );
      ensure(
        choice.mode !== "auto",
        "Unsupported capability. No authorized tool can fulfill this wish.",
      );
      w.mode = choice.mode;
    }
    if (w.mode === "data" && !ref && !name) {
      step("Selecting a table transform");
      const catalog =
        files.length === 1
          ? skills()
              .filter((t) => t.version.length === 64)
              .map((t) => ({
                ref: t.name + "@" + t.version,
                task: t.capability,
              }))
          : [];
      if (catalog.length) {
        const selection = await model.ask(
          "Choose a compatible registered transform or new.",
          { text, catalog },
          z.strictObject({
            ref: z.enum(["new", ...catalog.map((t) => t.ref)]),
          }),
        );
        if (selection.ref !== "new") ref = SkillRef.parse(selection.ref);
      }
      if (!ref) {
        const choice = await model.ask(
          "Name this new table transform using a short lowercase slug.",
          { text },
          z.strictObject({ create: SkillName }),
        );
        name = choice.create;
      }
    }
    const mode = w.mode;
    step("Planning " + mode);
    function reset() {
      rmSync(work, { recursive: true, force: true });
      mkdirSync(work, { recursive: true, mode: 0o700 });
    }
    reset();
    let delivery: string[] = [];
    if (game) {
      step("Building playable maze");
      ensure(
        !restricted(game.title, c.branding.forbiddenTerms),
        "Restricted game title",
      );
      const { html } = buildGame(game);
      atomic(join(work, "game.html"), html);
      save(join(work, "game.json"), game);
      delivery = ["game.html", "game.json"];
      w.checks = [
        "Validated maze settings",
        "All collectibles and exit reachable",
      ];
    } else if (preset) {
      step("Checking bundled Snake game");
      const source = readBounded(safe(home, "examples/snake.html"), 100000)
        .toString("utf8")
        .replaceAll("\r\n", "\n");
      ensure(
        hash(source) ===
          "f6085c374e01272a77ed8078ec688abe0e5bdc05a929b87008fa8d6e6037cddb",
        "Bundled Snake checksum mismatch",
      );
      ensure(
        !restricted(source, c.branding.forbiddenTerms),
        "Restricted terms in bundled game",
      );
      atomic(join(work, "snake.html"), source);
      delivery = ["snake.html"];
      w.checks = ["Bundled Snake preset SHA256"];
    } else if (mode === "software") {
      ensure(
        software,
        "Select software mode and approve the source references",
      );
      if (!w.run) {
        save(job(id, "reserved.json"), w.tokens);
        w.run = begin(software);
      }
      const reserved = json<number>(job(id, "reserved.json"));
      const inferenceBudget = {
        maxTokens: c.budgets.maxTokens - reserved,
        modelPath: c.inference.modelPath,
      };
      step("Engineering");
      const child = await run(w.run, "finalized", signal, {
        model: modelOverride,
        inferenceBudget,
        progress: (s) => {
          w.tokens = reserved + s.tokens;
          w.attempts = s.attempts;
          step(
            s.stage +
              (s.modules ? ` ${s.modules.completed}/${s.modules.total}` : ""),
          );
        },
      });
      ensure(
        child.output && child.status === "completed",
        "Software release blocked",
      );
      w.checks = child.checks.filter((x) => x.passed).map((x) => x.name);
      w.output = child.output;
      archive(local(child.output), join(work, "source.zip"));
      delivery = ["source.zip"];
      if (existsSync(local(child.output + "/preview.jpg"))) {
        atomic(
          join(work, "preview.jpg"),
          readBounded(local(child.output + "/preview.jpg")),
        );
        delivery.push("preview.jpg");
      }
    } else if (mode === "editor") {
      ensure(!files.length, "Open attachments in the editor");
      step("Checking editor source and dependencies");
      w.checks = await packageEditor(work, c, signal);
      delivery = ["editor.zip"];
    } else if (mode === "data") {
      ensure(
        files.length <= 1 && (!ref || files.length === 1),
        "Provide one JSON table",
      );
      const input = files[0];
      if (input)
        ensure(
          input.name.endsWith(".json") && input.bytes.length <= 1000000,
          "Provide a JSON row array up to 1 MB",
        );
      const rows = input
        ? Rows.parse(JSON.parse(input.bytes.toString()))
        : undefined;
      let definition = ref ? loadSkill(ref).definition : r.definition;
      let tests, problem;
      while (true) {
        try {
          if (!definition) {
            step("Designing isolated skill");
            const draft = await design(
              model,
              text,
              Object.keys(rows?.[0] ?? {}),
              tests,
              problem,
            );
            tests = draft.suite;
            definition = await draft.implement();
          }
          step("Running skill regression tests");
          const results = await applySkill(definition, signal, rows);
          signal.throwIfAborted();
          validated(id);
          ensure(
            !restricted(JSON.stringify(definition), c.branding.forbiddenTerms),
            "Restricted terms in skill",
          );
          w.skill = ref ?? register(SkillName.parse(name), text, definition);
          save(join(work, "skill.json"), definition);
          delivery = ["skill.json"];
          if (results) {
            save(join(work, "result.json"), results);
            delivery.unshift("result.json");
          }
          w.checks = [
            "Bounded transform schema",
            definition.cases.length + " sandbox regression cases",
          ];
          break;
        } catch (e) {
          if (
            ref ||
            r.definition ||
            signal.aborted ||
            w.attempts >= c.budgets.maxRepairAttempts ||
            !tests
          )
            throw e;
          w.attempts++;
          definition = undefined;
          problem = message(e);
          step("Repairing skill");
        }
      }
    } else {
      const schema = {
        graphic: Graphic,
        video: Timeline,
        audio: AudioMix,
        scene: SceneDraft,
      }[mode];
      const names = files.map((f) => f.name);
      ensure(
        !files.length || mode === "video" || mode === "audio",
        "Graphics require a layer or scene description. Attachments would be unused.",
      );
      let problem: string | undefined;
      while (true) {
        reset();
        const meta = [];
        for (const file of files) {
          ensure(
            /\.(mp4|mov|webm|mp3|wav|jpg|jpeg|png|ogg|flac|m4a|mkv)$/.test(
              file.name,
            ),
            "Unsupported media input",
          );
          atomic(join(work, file.name), file.bytes);
          meta.push(await inspect(work, file.name, signal));
        }
        try {
          step("Designing " + mode + " project");
          const recipe = Recipe.parse(
            r.recipe ??
              (mode === "scene" && lionPrompt(text)
                ? seatedLion()
                : undefined) ??
              (await model.ask(
                mode === "scene"
                  ? "Design a version 1 scene using numeric XYZ triples in Blender coordinates, Z up. Use positive scales and zero spin for static models. Default to glb format for models unless another format is requested. Use width and height 1024. Avoid existing trademarks."
                  : "Return an original version 1 project. Use zero-based asset indices, seconds, pixel coordinates and default 1280x720 at 24 fps. Use the requested format. For video positions are offsets from center. For graphics text height is font size. Avoid existing trademarks.",
                {
                  text,
                  meta,
                  problem,
                  theme: [c.branding.primaryColor, c.branding.secondaryColor],
                },
                schema as z.ZodType<Recipe>,
              )),
          );
          ensure(
            recipe.kind === mode &&
              !restricted(JSON.stringify(recipe), c.branding.forbiddenTerms),
            "Invalid or restricted project",
          );
          step("Rendering and checking " + mode);
          const result = await render(work, recipe, names, signal);
          delivery = result.delivery;
          w.checks = result.checks;
          break;
        } catch (e) {
          if (
            r.recipe ||
            signal.aborted ||
            w.attempts >= c.budgets.maxRepairAttempts ||
            problem === message(e) ||
            (!state.tokens && !modelOverride)
          )
            throw e;
          problem = message(e);
          w.attempts++;
          step("Repairing project");
        }
      }
    }
    signal.throwIfAborted();
    step("Verifying delivery");
    validated(id);
    const prepared = join(work, "release");
    mkdirSync(prepared);
    save(join(work, "verification.json"), {
      version: 1,
      mode,
      inputs: items.map(({ file, sha256 }) => ({ file, sha256 })),
      checks: w.checks,
    });
    w.artifacts = [...delivery, "verification.json"].map((file) => {
      const bytes = readBounded(safe(work, file), limit);
      ensure(bytes.length, "Empty artifact");
      atomic(safe(prepared, file), bytes);
      return { name: file, sha256: hash(bytes), bytes: bytes.length };
    });
    step("Committing verified files");
    mkdirSync(local("output"), { recursive: true });
    ensure(!existsSync(local(dest)), "Delivery already exists");
    signal.throwIfAborted();
    renameSync(prepared, local(dest));
    w.output ??= dest;
    w.status = "completed";
    step("Delivered");
    return w;
  } catch (e) {
    w.error = message(e);
    w.status = outer.aborted || stop.signal.aborted ? "cancelled" : "failed";
    step(w.status);
    throw Error("Wish " + id + " " + w.error);
  } finally {
    clearInterval(timer);
    try {
      rmSync(job(id, "stop"), { force: true });
      rmSync(work, { recursive: true, force: true });
    } finally {
      release();
    }
  }
}
