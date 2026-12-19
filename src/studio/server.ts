import { chat } from "../inference/chat.js";
import { doctor } from "../commands/runtime.js";
import { dispatch } from "../commands/index.js";
import { approvedEvidence } from "../orchestration/index.js";
import { investigation } from "../evidence/investigate.js";
import { privateFile } from "../domain/fs.js";
import { runId } from "../domain/types.js";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { settings } from "../authorization/index.js";
import { home, ensure, local } from "../domain/fs.js";
import {
  artifact,
  status,
  cancelWish,
  history,
  executeWish,
} from "../wishes/index.js";
import { approveWish, validated } from "../wishes/approval.js";
import { skills } from "../skills/index.js";
import { Timeline } from "../media/types.js";
import { listen, shell, download } from "./http.js";

export async function studio(
  port: number,
  signal: AbortSignal,
  initial?: string,
) {
  let active = "";
  function start(id: string) {
    ensure(!active, "Wait for the current wish or cancel it first");
    active = id;
    const promise = executeWish(id, signal);
    void promise
      .catch(() => {})
      .finally(() => {
        active = "";
      });
    return promise;
  }
  return listen(
    port,
    signal,
    (path) => {
      if (path === "/" || path === "/editor")
        return {
          mime: "text/html",
          data: shell(path === "/" ? "studio" : "editor"),
        };
      if (/^\/(studio|editor)\.(js|css)$/.test(path))
        return {
          mime: path.endsWith(".js") ? "text/javascript" : "text/css",
          data: readFileSync(join(home, "dist", path.slice(1))),
        };
    },
    async (path, data, files, req, res) => {
      if (req.method === "GET") {
        const m = /^\/file\/([a-f0-9-]{36})\/([\w.-]+)$/.exec(path);
        if (m) {
          download(req, res, artifact(m[1]!, m[2]!), m[2]!);
          return;
        }
        if (path === "/health")
          return {
            ...(await doctor()),
            inference: settings().inference,
            api: settings().endpoint,
          };
        if (path === "/runs") {
          const dir = privateFile("runs");
          return existsSync(dir)
            ? readdirSync(dir)
                .filter((id) => runId.safeParse(id).success)
                .flatMap((id) => {
                  try {
                    const summary = investigation(id);
                    return [
                      {
                        id,
                        label: summary.artifacts[0]?.path,
                        stage: summary.stage,
                      },
                    ];
                  } catch {
                    return [];
                  }
                })
            : [];
        }
        if (path === "/home") {
          const c = settings();
          const models = existsSync(local("models"))
            ? readdirSync(local("models"), { withFileTypes: true })
                .filter(
                  (f) => f.isFile() && /^[a-zA-Z0-9_.-]+\.gguf$/.test(f.name),
                )
                .map((f) => f.name)
            : [];
          return {
            history: history(),
            initial,
            active,
            models,
            skills: skills(),
            endpoint: c.endpoint,
            model: c.endpoint?.model ?? c.inference.modelPath,
            ready: existsSync(
              local(c.inference.modelPath.replace(/^\.\//, "")),
            ),
            budgets: c.budgets,
            project: c.project,
          };
        }
        if (path === "/history") return { history: history(), active };
        throw Error("Unknown view");
      }
      if (path === "/cancel") return cancelWish(z.string().uuid().parse(data));
      if (path === "/render") {
        const { recipe } = z
          .strictObject({ approved: z.literal(true), recipe: Timeline })
          .parse(data);
        const w = approveWish(
          { text: "Export timeline", approved: true, recipe },
          files,
        );
        const result = await start(w.id);
        return {
          id: w.id,
          files: result.artifacts.map((a) => a.name),
          checks: result.checks,
        };
      }
      ensure(!active, "A wish is running");
      if (path === "/chat") {
        const stop = new AbortController();
        res.once("close", () => stop.abort());
        return chat(data, AbortSignal.any([signal, stop.signal]));
      }
      if (path === "/investigate") {
        const { command, args } = z
          .strictObject({
            command: z.enum([
              "analyze",
              "search_evidence",
              "get_evidence",
              "get_relationships",
              "investigation_summary",
              "plan",
            ]),
            args: z.unknown(),
          })
          .parse(data);
        return dispatch(command, args, signal);
      }
      if (path === "/snapshot") {
        const run = runId.parse(data);
        return { run, ...approvedEvidence(run), summary: investigation(run) };
      }
      if (path === "/resume") {
        const id = z.string().uuid().parse(data);
        validated(id);
        void start(id);
        return status(id);
      }
      ensure(path === "/wish", "Unknown request");
      const wish = approveWish(data, files);
      void start(wish.id);
      return status(wish.id);
    },
  );
}
