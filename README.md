# Genie 2.0

[How to run Genie](HOW_TO_RUN.md) · [Capabilities and requirements](CAPABILITIES.md) · [Verification results](docs/verification.md)

Genie turns authorized observations and functional requirements into an independently implemented project. Use the local Studio, the Node.js CLI or a local Model Context Protocol server. The design draws on [REA's evidence workflows](https://github.com/morluto/rea) and uses a separate, original implementation.

Genie records what an input establishes, derives a behavioral specification, generates code with a local model and checks the result in disposable containers. Only verified candidates reach `output/`.

## Make a wish

On Linux with Node 22+ installed, start the local interface from this checkout.

```sh
npm ci --ignore-scripts
npm run build
node dist/cli/index.js serve
```

Open the private loopback link printed by Genie. Studio supports attachments, approved follow-ups, progress, local history, a skill library, model selection, resource limits and artifact previews. The integrated video editor runs locally. For the required creative tools and CLI examples, see [Studio and local wishes](docs/wishes.md).

| Goal | Example |
| --- | --- |
| Make a still without a model | `genie wish "Create a poster" --recipe examples/wishes/poster.json --approve` |
| Render a Blender animation | `genie wish "Animate a cube" --recipe examples/wishes/scene.json --approve` |
| Deliver a finished movie | `genie wish "Trim the first three seconds and fade out" --mode video --file clip.mp4 --approve` |
| Package a standalone timeline editor | `genie wish "Build a professional video editor" --approve` |
| Create a reusable skill | `genie skills create revenue "Sum by region" --definition examples/wishes/revenue.json --approve` |
| Generate a full-stack application | `genie wish "Build an inventory web app" --mode software --approve` |

Free-form generation requires your own GGUF and the isolated inference environment. Explicit creative recipes, the integrated editor and defined table skills can run without weights. Software releases and standalone editor packaging require prepared Docker tools. New local skills are constrained to tested JSON table operations. Genie has no general-purpose plugin installer or automatic publishing.

## Two ways to build software

Use `genie ask "Build a local music player with playlists" --approve` after setup for autonomous generation. For larger projects, add `--plan-only` and hand individual modules to a local coding agent with `genie mcp --builder-run RUN_ID`. Both modes apply the same release checks. See the [workflow guide](docs/large-projects.md) and the [source comparison with REA](docs/rea-comparison.md).

## Try analysis without a model

Use a current Node.js 22 or 24 release and npm. Run these commands from the checkout. The included demonstration inputs describe a task list.

```sh
npm ci --ignore-scripts
npm run build
node dist/cli/index.js authorize --manifest examples/manifest.json --approve
node dist/cli/index.js analyze --manifest examples/manifest.json --json
```

Use the returned UUID in place of RUN_ID.

```sh
node dist/cli/index.js get-evidence --run RUN_ID --limit 10
```

For the short command, run `npm link --ignore-scripts` in this checkout after building. Using `node /absolute/path/to/Genie/dist/cli/index.js` works without linking.

## Generate a project

Generation targets Linux x86-64 with local rootless Docker, seccomp, BuildKit and an operator-supplied, instruction-tuned GGUF with chat formatting and a 32k context. Allow ample disk space for container layers, dependency caches, two vulnerability databases and model weights. Use a model that fits the 6 GiB inference limit including its context cache. No weights are bundled or automatically downloaded.

1. From a new, trusted workspace, run `genie init`. Skip initialization when working directly in this checkout.
2. Edit `genie.config.json`. Put the GGUF at `models/model.gguf` or set another workspace-relative path. The unprivileged container must be able to read the weights.
3. Run `genie prepare` while connected. It builds images from the bundled public dependency catalogs, pulls pinned tools and downloads whole advisory databases. Refresh at least weekly. Inference and generated builds use no network.
4. Run `genie doctor`. Resolve missing prerequisites before launching the agent.
5. Create a manifest and review all listed files. Explicit approval binds their hashes and the current configuration to the operator's local record.
6. Run the workflow. Genie proceeds automatically after authorization, including its repair attempts.

```sh
genie authorize --manifest manifest.json --approve
genie run --manifest manifest.json --json
```

The final response contains the verified output path. Run `genie report --run RUN_ID` to inspect checks. Review generated code and license obligations before distributing or deploying it.

### Inputs and approval

Paths are relative to the workspace where Genie was started. Use only material you own or have permission to analyze and independently implement. The manifest records your attestation. Genie cannot independently verify rights.

```json
{
  "basis": "written-permission",
  "permission": "Internal authorization record ENG-123 for this input set",
  "purpose": "local-clean-room",
  "inputs": [
    { "path": "requirements.md", "role": "requirements" },
    { "path": "references/session.har", "role": "reference" }
  ]
}
```

Use `owned`, `licensed` or `written-permission`. At least one requirements file is mandatory. Reauthorize changed inputs or configuration and start a fresh run. Add a separately approved `logo` entry matching `branding.logo` to supply an original PNG up to 1 MB.

| Input | Extraction |
| --- | --- |
| Markdown, text, JSON and YAML | Requirements, declarations, structured fields |
| JavaScript, TypeScript, JSX, TSX and Python | Static declarations, imports and route candidates |
| OpenAPI and HAR | Declared operations or observed methods, paths and statuses |
| Playwright trace ZIPs and JSON event logs | Event sequences and supported action fields |
| ZIP source bundles | Bounded in-memory parsing of supported members |

Use concise requirements with observable results and error cases. Source code is parsed without execution. Captures are never replayed. Images and other unsupported archive assets are excluded. Classification is partial and static analysis cannot infer every runtime behavior.

### Project settings

| Field | Choices |
| --- | --- |
| `project.target` | `web`, `api`, `fullstack`, `library` |
| `project.frontend` | `react-typescript`, `react-javascript` |
| `project.backend` | `fastapi`, `node-typescript`, `node-javascript` |
| `project.database` | `sqlite`, `postgresql` |
| `project.name`, `namespace`, `trademarks` | Product name, npm-style scope and operator-owned terms |
| `branding` | Hex theme colors, optional logo, forbidden third-party terms |

The backend selection also chooses the library language. Libraries use plain Python or Node exports. API builds use FastAPI or Fastify. SQLite uses a local file. The optional PostgreSQL runtime is installed from the pinned Linux x86-64 package. On systems with a restrictive file creation mask, make its native directory readable by the container user. PostgreSQL builds use temporary local storage and a loopback-only test database. Applications should read their deployment connection from `DATABASE_URL`.

The [configuration schema](configs/schemas/config.json) and [manifest schema](configs/schemas/manifest.json) describe validated fields. The generated dependency catalogs are fixed. Extend them and their locks deliberately when adding a framework.

## CLI and MCP

| Operation | Command |
| --- | --- |
| Readiness and preparation | `genie doctor`, `genie prepare` |
| Check an approval | `genie validate-authorization --manifest manifest.json` |
| Start a staged run | `genie analyze --manifest manifest.json` |
| Page observations | `genie get-evidence --run RUN_ID --offset 0 --limit 20` |
| Derive or retrieve a specification | `genie spec --run RUN_ID` |
| Create an internal source revision | `genie generate --run RUN_ID` |
| Verify without publishing | `genie verify --run RUN_ID` |
| Finish a staged or interrupted run | `genie resume --run RUN_ID` |
| Inspect, cancel or restore | `genie status`, `genie report`, `genie cancel`, `genie rollback` with `--run RUN_ID` |
| Launch local MCP | `genie mcp` |

Use `--json` for compact output. Logs go to stderr. Successful commands exit 0. Operational failures exit 1, failed readiness checks and CLI usage errors use 2 or the CLI parser's status, and cancellation uses 130.

Register [the stdio example](configs/examples/mcp.json) with a trusted local MCP client. Replace both absolute paths and ensure the client's working directory is the approved workspace. Some clients require a wrapper script to set the working directory. The [tool schemas](configs/schemas/tools.json) share validators and handlers with the CLI. MCP cannot grant approval or prepare network dependencies. `genie_run` and `genie_resume` return a run ID for polling while the server remains alive. Use `genie_status`, `genie_cancel` and `genie_report`. For background wishes, use the [wish and skill tools](docs/wishes.md#mcp-and-verification). Never connect a hosted client that would forward private results.

## Verification and recovery

```sh
npm run verify
npm run security
npm run test:containers
npm run test:repair
npm run test:creative
npm run test:wishes
```

The creative fixture verifies a real MCP handoff, audio playback, drawing, undo, persistence and HTTP behavior using scripted model responses. The first command runs type checking, lint, compilation, unit tests, recovery simulations and a real stdio integration test. The remaining commands require the prepared local images and advisory databases. Container tests exercise generated applications and libraries. The repair test supplies scripted model outputs to reproduce a TypeScript error and verifies the correction through the real sandbox and security gates. Test adapters are unavailable through the CLI and MCP.

Runs retain evidence, designs, source checkpoints, a component inventory, journal and check reports in `.genie/runs/RUN_ID/`. Failed gates prevent publication. Restore an unpublished revision with `rollback` or retry an interrupted run with `resume`. Budget consumption persists. The default limits are five repairs, 250,000 tokens, 600 seconds per command group and one hour total. Smaller input sets may be needed for the model context window.

The optional GitHub Actions workflows run only on manual dispatch. Share only reviewed generated code. Dispatching a workflow sends that checkout and resulting artifacts to GitHub. No automatic remote creation, package publication or deployment occurs.

See [release verification](docs/verification.md), [architecture](docs/architecture.md), [security boundaries](SECURITY.md) and [contribution guidance](CONTRIBUTING.md).
