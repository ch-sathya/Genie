# Building a project in stages

Use a trusted local MCP client with a local model. Give the implementation agent only the scoped MCP connection and no access to the host workspace, analyst history, network or raw reference bundle. The server limits its own tools. It cannot disable other tools an external client possesses.

## Starting a run

Complete the [one-time setup](../README.md#generate-a-project). Set your project type and branding first. For an original request, choose one of the following.

```sh
genie ask "Build a local music player with a queue and saved playlist names" --approve
genie ask - --approve --plan-only < examples/editor.md
```

The first command runs autonomously. The second stops with a run ID and module plan. Use stdin for private text so it stays out of shell history. These commands create a local manifest for the provided text under `.genie-requests/`. Only the prompt is approved. A path mentioned in text does not authorize access to that path.

For a project with authorized reference files, use the existing manifest workflow. In an initialized checkout the supplied examples can also be run as manifests.

```sh
genie authorize --manifest examples/music.json --approve
genie analyze --manifest examples/music.json
genie plan --run RUN_ID
```

Static analysis runs locally. Genie uses the [selected provider](providers.md) for specifications and planning. An autonomous run plans multiple behaviors automatically. A single behavior can use direct generation. Use an explicit plan for an interactive handoff.

## Implementing one module

Start a separate stdio session from the approved workspace with the selected run ID.

```sh
genie mcp --builder-run RUN_ID
```

The restricted server exposes five tools. A coding agent calls `genie_task` with `{"run":"RUN_ID"}` and gets one assignment, its allowed files, the interfaces it depends on, the behavior checks, the project settings and a base digest. For a completed candidate, specify the zero-based module index to inspect or repair.

Submit complete file contents with `genie_submit`. Use the exact run, module number and digest returned by the tools. Include every assigned file on its first submission. The example below illustrates a single-file assignment.

```json
{
  "run": "RUN_ID",
  "module": 0,
  "base": "DIGEST_FROM_TASK",
  "files": [
    {
      "path": "web/src/audio/format.ts",
      "content": "export function seconds(ms: number) { return ms / 1000 }"
    }
  ]
}
```

Refresh the task after a stale digest rejection. Continue until all modules have been submitted. Use `genie_review` for full-project validation without automatic repair or publication. Set the client timeout high enough for the build. Read diagnostics with `genie_report` and progress with `genie_status`. Corrections consume the same project repair budget. A submit response indicates accepted source, not a verified application.

The CLI equivalents are `genie task --run RUN_ID`, `genie submit --run RUN_ID --changes patch.json`, and `genie review --run RUN_ID`. The CLI takes the run ID from the command line. To hand remaining work back to the autonomous agent and publish after verification, run `genie resume --run RUN_ID`. It rechecks approval and the complete candidate.

## Scale and recovery

Genie condenses large evidence sets in local batches and validates their original fact citations. Each planned behavior requires an assertion. Modules have unique file owners and can depend only on prior modules. The implementation model receives the current module and its dependency contracts, with scoped diagnostics on repair. Module checkpoints survive interruption. Rollback moves to an earlier revision or reopens the last module. It does not refund time, tokens or retries.

A plan can cover up to 30 behaviors across 64 modules, with eight files per module and 192 files per project. Generated application source is capped at 2 MB of serialized JSON. The context, time and token budgets can bind earlier. Separate products into independently testable releases when these limits apply. A user request cannot add arbitrary packages, executables or unapproved reference material.

## Browser checks

A browser check uses an accessible label or button name as its target. In addition to filling, clicking and checking visible text, the runner can select options, press supported keys, reload and compare field values. `upload-tone` supplies a generated test WAV. `playing` and `paused` check the actual media element. `drag` takes four fractional coordinates in JSON. `pixel` takes two coordinates and an expected eight-digit RGBA hex color. No host path or arbitrary test script is accepted from the model.
