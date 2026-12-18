import { contracts, type Command } from "../contracts/index.js";
import { type Plan, taskFor } from "../generation/plan.js";
import { approved } from "../authorization/index.js";
import { doctor } from "./runtime.js";
import { json } from "../domain/fs.js";
import { path, read, rollback } from "../checkpoints/index.js";
import {
  begin,
  cancel,
  evidencePage,
  report,
  run,
} from "../orchestration/index.js";
import type { State } from "../domain/types.js";
export async function dispatch(
  name: Command,
  input: unknown,
  signal: AbortSignal,
  background = false,
  progress?: (s: State) => void,
) {
  const contract = contracts[name];
  const args = contract.input.parse(input) as {
    manifest: string;
    module?: number;
    run: string;
    offset?: number;
    limit?: number;
  };
  async function handle() {
    switch (name) {
      case "doctor":
        return doctor();
      case "validate_authorization":
        return { approval: approved(args.manifest).digest };
      case "task":
        return taskFor(args.run, args.module);
      case "submit": {
        const { run: id, ...submission } = contracts.submit.input.parse(input);
        return run(id, "generated", signal, {
          progress,
          submission,
        });
      }
      case "review":
        return run(args.run, "verified", signal, {
          progress,
          reviewOnly: true,
        });
      case "get_evidence":
        return evidencePage(args.run, args.offset, args.limit);
      case "status":
      case "report":
        return report(args.run);
      case "cancel":
        return cancel(args.run);
      case "rollback":
        return rollback(args.run);
      default: {
        const id =
          name === "run" || name === "analyze"
            ? begin(args.manifest)
            : args.run;
        const goal = (
          {
            analyze: "analyzed",
            create_spec: "specified",
            plan: "planned",
            generate: "generated",
            verify: "verified",
            run: "finalized",
            resume: "finalized",
          } as const
        )[name];
        if (background && (name === "run" || name === "resume")) {
          const pending = run(id, goal, signal);
          void pending.catch(() => {
            /* execute writes failures to the journal */
          });
          const state = read(id);
          if (state.status !== "running") return pending;
          return state;
        }
        const state = await run(id, goal, signal, { progress });
        if (name === "plan")
          return { ...state, plan: json<Plan>(path(id, "plan.json")) };
        if (name === "create_spec")
          return {
            ...state,
            spec: json<{ spec: unknown }>(path(id, "design.json")).spec,
          };
        return state;
      }
    }
  }
  return contract.output.parse(await handle());
}
