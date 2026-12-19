# Genie

**Investigate an approved project, turn observations into testable requirements, and build an independent implementation.** Use Genie on its own in a browser or terminal, or give its tools to a coding agent through the Model Context Protocol (MCP).

[Setup](HOW_TO_RUN.md) | [Model providers](docs/providers.md) | [Project agenda](AGENDA.md) | [Capabilities](CAPABILITIES.md) | [Security](SECURITY.md) | [Verification](docs/verification.md)

## Run locally or deploy on Render

| Workflow | Start here | Access |
|---|---|---|
| Windows desktop | Run `npm run setup:local`, then open `Start Genie.cmd` | Private browser link on this PC |
| Local Studio on Node 24 | `npm ci --ignore-scripts --include=dev`, `npm run build`, `npm start` | Loopback port 4317 by default |
| Render, including mobile browsers | Deploy [render.yaml](render.yaml) using the [deployment guide](DEPLOYMENT.md) | Single-user HTTPS chat and planning |

**Render setup.** The Blueprint sets `HOST=0.0.0.0`, `GENIE_DEPLOYMENT=cloud`, `NODE_ENV=production` and generates `GENIE_AUTH_SECRET`. Render supplies `PORT` and `RENDER_EXTERNAL_URL`. Retrieve the generated secret privately in the Environment panel. Set `GENIE_PROVIDER`, `GENIE_MODEL` and `GENIE_API_KEY` for hosted inference. Health checks use `/healthz`. Engineering, uploads and local tools stay on the desktop. Cloud chat storage is ephemeral unless you mount a private disk.

[Architecture](ARCHITECTURE.md) | [Model and hardware guide](MODELS.md) | [Render variables](DEPLOYMENT.md) | [REA comparison](docs/rea-comparison.md)

![Genie desktop assistant in a test workspace](docs/studio-preview.png)

## Manage conversations and wishes

In **AI assistant**, choose **New chat** to start a saved conversation. Search by title or message. Use the pencil to rename and the trash icons to remove a chat or message. **Clear** resets the draft. **Temporary chat** skips the server conversation store. Up to four previous exchanges are sent to the selected model.

In **Recent wishes**, filter by text or use the trash icon beside a wish. The heading's trash icon clears all wish history including entries older than the visible 100. Exports are kept in `output/wish-ID` by default. Select the checkbox only if you also want verified exports removed. Active jobs must finish or be cancelled first. Independent engineering runs and their inputs remain available.

## Windows Analysis Lab

Open **Start Genie.cmd** and choose **Analysis Lab** for trusted native, Android, .NET and firmware inputs, recorded logs or live diagnostics. Run `npm run tools:install` after setup to install the optional providers. [Read the architecture, limits and CLI guide](docs/analysis-lab.md).

The optional `npm run model:upgrade` downloads Qwen2.5-Coder 3B Instruct alongside 1.5B Instruct. Run `npm run model:benchmark` with heavy tools idle to compare them before switching.

## Choose a workflow

| Goal | Start here | What you need |
| --- | --- | --- |
| Explore evidence or compare versions | Studio or CLI | Node 24 and approved inputs |
| Chat or draft a plan | AI assistant or `chat` | A local GGUF or a [model endpoint](docs/providers.md) |
| Work with your coding agent | `mcp` over stdio | A trusted MCP client. Its own model can interpret evidence |
| Generate and verify a software project | `ask` or `run` | Configured inference and the [Linux build environment](HOW_TO_RUN.md#enable-free-form-generation) |
| Edit video, render media or apply table skills | [Studio and wishes](docs/wishes.md) | The tools for the selected operation |

Genie runs from a clone. It has no dependency on an REA checkout, a hosted Genie account or a particular model vendor. [REA](https://github.com/morluto/rea) inspired the investigation workflow. The [comparison](docs/rea-comparison.md) describes the differences in supported inputs and outputs.

## Run from a fresh clone

Use Git, Node.js 24 and npm. Start in a terminal with the following commands.

```sh
git clone https://github.com/ch-sathya/Genie.git
cd Genie
npm ci --ignore-scripts
npm run build
npm run studio
```

Open the private loopback link printed in the terminal. Keep it private and use Ctrl+C to stop Studio. No weights or credentials are included. To try an offline example, open [Snake](examples/snake.html) from the checkout, or submit `create a simple snake game` in automatic mode. This delivers a checksum-verified bundled game. Custom games use the software workflow.

## First investigation

Review [the sample manifest](examples/manifest.json) before approval. From a second terminal in the repository, run the following.

```sh
node dist/cli/index.js authorize --manifest examples/manifest.json --approve
node dist/cli/index.js analyze --manifest examples/manifest.json --json
```

Use the returned `id` in place of `RUN_ID`, or open **Investigation** in Studio. Each observation links back to a source location. Inferred links and unknowns remain separate.

```sh
node dist/cli/index.js investigation-summary --run RUN_ID
node dist/cli/index.js search-evidence --run RUN_ID --query task
node dist/cli/index.js get-relationships --run RUN_ID
node dist/cli/index.js next-steps --run RUN_ID
```

Compare separately approved snapshots with `compare-runs --baseline OLD_ID --run NEW_ID`. The comparison counts added and removed observations by path, extraction method and content. Line shifts alone do not create changes. Use `--offset` and `--limit` for pagination. In Studio, open a saved investigation, select a different baseline and click **Compare runs**. See the [inspection coverage matrix](docs/rea-comparison.md) for file formats and limitations.

## Build a game on Windows

Double-click `Start Genie.cmd` from a built checkout. The launcher opens a private loopback session in your browser. Leave the console open while using Studio and press Ctrl+C to stop it.

Choose **Game builder**. Set the title, palette, size, number of diamonds and seed, then select **Build and play**. Every board is checked for a reachable exit and reachable collectibles. Use arrows, WASD or swipe. Download `game.html` for offline play and `game.json` to reproduce the board.

```sh
node dist/cli/index.js wish "Build a maze" --game examples/wishes/maze.json --approve
```

This builder generates a maze from a fixed game engine and validated settings. It never runs arbitrary model-written JavaScript in the Studio origin. Full software generation and media rendering have separate Linux requirements.

## Bring a model

The default is local llama.cpp inference. `npm run setup:local` installs dependencies, builds the app, verifies a Qwen GGUF download and tests inference. To use an existing model server instead, follow the [provider guide](docs/providers.md). Supported protocols are OpenAI Chat Completions, Anthropic Messages and Ollama Chat. Other models can use a compatible gateway. The model must follow structured JSON requests.

```sh
npm run model:test
node dist/cli/index.js chat "Plan a searchable inventory" --plan
npm run doctor
```

Doctor reports individual capabilities. A missing build environment can produce exit code 2 while chat and evidence tools remain available. Remote inference sends task data to the chosen endpoint. Select the provider before approving inputs.

## Use Genie as an agent

Register [the stdio configuration](configs/examples/mcp.json) in your MCP client. Replace the executable script path and working directory with absolute paths. Use the checkout as the working directory for the sample. For a separate workspace, run `node /absolute/path/to/Genie/dist/cli/index.js init` there first.

| MCP prompt | What your agent does |
| --- | --- |
| `genie_investigate` | Review observations, cite fact IDs and identify missing evidence |
| `genie_compare` | Compare two approved runs and summarize changes |
| `genie_implement` | Plan a scoped handoff, submit modules and check results |

The host agent can inspect evidence without a second model. `genie_assist`, specification generation, planning and autonomous repairs use Genie's configured provider. Only the operator can approve inputs. For an implementation-only agent, start `node dist/cli/index.js mcp --builder-run RUN_ID`. It can access only the selected run's task, submission, review, status and report tools. See [module handoff](docs/large-projects.md).

## Generate a project

For a plan only, run `node dist/cli/index.js ask "Build an inventory tracker" --approve --plan-only`. Review the proposed checks and file ownership. For full generation, configure Linux x86-64 with rootless Docker, seccomp, BuildKit and delegated cgroup v2 controllers. Run `prepare` with network access and refresh the advisory databases at least weekly. Run `doctor` before proceeding.

```sh
node dist/cli/index.js run --manifest examples/manifest.json --json
node dist/cli/index.js report --run RUN_ID
```

Only verified software projects are published to `output/`. Generated code, model answers and exported reports require human review. Keep `.genie/`, credentials, models and personal inputs private.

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

The following commands use the optional short name. Run **npm link --ignore-scripts** from the built checkout or substitute **node dist/cli/index.js** for **genie**.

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
