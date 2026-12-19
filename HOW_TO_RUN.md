# How to run Genie

[Windows Analysis Lab](docs/analysis-lab.md) covers Ghidra, JADX, ILSpy, UEFI, debug diagnostics and the optional 3B Instruct benchmark.

## Desktop, server and phone access

- For a first Windows installation run `npm run setup:local` with Node 24, then open `Start Genie.cmd`. Use Ctrl+C to stop it. For a fixed local port run `npm start` after building.
- On Linux run `npm ci --ignore-scripts --include=dev` and `npm run build` before `npm start`. Follow the Linux isolation steps below for verified builds.
- On Android or iOS sign in through the HTTPS service described in [Deploy on Render](DEPLOYMENT.md). Phone access provides chat and planning. The desktop private URL is valid on that computer only.
- Read [Models](MODELS.md) for workstation sizing, custom GGUF files and GPU inference servers. Review [Architecture](ARCHITECTURE.md) for local and cloud data boundaries.

## Select a workflow

Start with the [standalone quickstart](README.md#run-from-a-fresh-clone). Use [provider setup](docs/providers.md) to connect an API instead of installing local weights. The [MCP instructions](README.md#use-genie-as-an-agent) explain how to use the tools from a host agent.

## Native Windows game workflow

With dependencies installed and the project built, open `Start Genie.cmd` or run `npm run studio`. Choose **Game builder** and select **Build and play**. Collect all diamonds and enter the gold ring. Use the JSON download to keep a copy of the settings. For keyboard control inside Studio, click inside the game first. Both the built-in maze builder and bundled Snake game run without Docker, Linux or a model.

`npm run test:studio` uses the installed Edge browser on Windows and a separate workspace under `.cache`. For other operating systems provide Chromium through `CHROMIUM` or install the Playwright Chromium browser. The test uses synthetic approved inputs and no model endpoint.

## Windows local AI

Use x64 Node 24, npm, curl and optionally Python 3.12 on PATH. Substitute the path to your checkout in CMD.

~~~cmd
cd /d C:\path\to\Genie
npm run setup:local
npm run studio
~~~

Setup reinstalls locked dependencies with lifecycle scripts disabled, builds Genie, downloads [Qwen2.5-Coder 1.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/blob/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf) and verifies SHA256 before installing it as models/model.gguf. Allow 1.12 GB for weights plus space for npm dependencies. Setup preserves existing models. If interrupted, inspect and move aside the incomplete .part file before retrying. Setup needs internet access. Chat runs locally without an API key.

Open the private URL printed by Studio. On subsequent starts use **npm run studio**. AI assistant offers chat and advisory plans. Model manager shows installed files and a live prompt test. System health separates analysis, inference, isolated builds and media. The doctor command returns exit code 2 if full generation is unavailable, even when chat works.

~~~cmd
npm run doctor
npm run model:test
node dist/cli/index.js chat "Describe a task tracker"
node dist/cli/index.js chat "Create a task tracker with search" --plan
~~~

In genie.config.json, inference.runtime selects native or docker. The native profile starts at 4096 context tokens, two threads and one request per workspace. Close heavy programs on an 8 GB machine. Shorten requests or clear history on context errors. Higher contextSize consumes more memory. For custom trusted GGUF files set modelPath to a workspace-relative path and run the model test directly. Setup verifies only the Qwen file. Configuration changes invalidate existing approvals.

For isolated inference on Linux choose docker or omit runtime. Docker uses a fixed 32768-token context and two threads. Software builds and release checks require the Linux prerequisites below. With native context sizes up to 4096, a single short full-stack requirement uses a compact one-behavior specification. Single-behavior full-stack plans group both required entry points into one module. The small model may return incomplete JSON or invalid specifications for full module plans. Review outputs, simplify the requirements or try a more capable model.

## Investigate approved inputs

Approve a manifest as shown below, then open **Investigation** and enter its workspace-relative path. Select saved runs to reopen them. Search terms match word prefixes including file paths. Select a fact to filter inferred links and click an endpoint to navigate related links. Review evidence and unknowns before creating a module plan. Chat drafts cannot replace specification checks. Export JSON or Markdown from the investigation and keep these reports private.

~~~cmd
node dist/cli/index.js investigation-summary --run RUN_ID
node dist/cli/index.js search-evidence --run RUN_ID --query task --limit 20 --offset 0
node dist/cli/index.js get-relationships --run RUN_ID
node dist/cli/index.js next-steps --run RUN_ID
~~~

Use the ID from analysis. Add --node ID for a specific endpoint or supporting fact. Use CLI pagination for results beyond the first 50 matches or links in Studio. MCP exposes these commands with the genie_ prefix and underscores. The restricted builder retains its allowlist. Each search builds a temporary SQLite FTS5 index from approved evidence. Python analysis uses the bundled fallback parser when Python is missing, parsing fails or source exceeds 512 KiB. Keep parser availability consistent for checkpoint replay.

## Start Studio on Linux

Use Linux with Git, npm and Node.js 22 or 24. The initial dependency installation needs registry access or a populated npm cache. You can open Studio without Docker or an AI model.

```sh
git clone https://github.com/ch-sathya/Genie.git
cd Genie
npm ci --ignore-scripts
npm run build
node dist/cli/index.js serve
```

Open the private link printed in the terminal. The server listens on IPv4 loopback, port 4317. Keep the link private. To choose another port, run `node dist/cli/index.js serve --port 4321`. Press Ctrl+C to stop the server.

Run the remaining examples from the repository root in a second terminal. The guides use `genie` as shorthand for `node dist/cli/index.js`. To install that shorthand for this checkout, run `npm link --ignore-scripts` after building.

## Try a first job without a model

Review [the sample manifest](examples/manifest.json) and its inputs before approval. Use `--approve` only for material you own or have permission to use.

```sh
node dist/cli/index.js authorize --manifest examples/manifest.json --approve
node dist/cli/index.js analyze --manifest examples/manifest.json --json
```

Copy the returned `id` into the following command in place of `RUN_ID` to inspect the evidence.

```sh
node dist/cli/index.js get-evidence --run RUN_ID --limit 10
```

## Render and edit media

On Debian 13, install the local creative tools using the following command. Enable unprivileged user namespaces for Bubblewrap on the host. See [the creative toolchain guide](docs/wishes.md#install-and-run) for versions and codec requirements.

```sh
sudo apt-get install bubblewrap util-linux ffmpeg inkscape blender python3 fonts-dejavu-core
node dist/cli/index.js wish "Create a poster" --recipe examples/wishes/poster.json --approve
node dist/cli/index.js wish "Animate a cube" --recipe examples/wishes/scene.json --approve
```

Find verified files under `output/wish-WISH_ID/` or select the wish in Studio. For manual video editing, open **Video editor**, authorize the media, import your clips and add them to the timeline. Save the project JSON along with the original files in import order.

## Enable free-form generation

1. On Linux x86-64, configure local rootless Docker with BuildKit, seccomp and delegated cgroup v2 controllers.
2. Configure a [provider](docs/providers.md). For Docker inference, place an authorized, instruction-tuned GGUF model at `models/model.gguf`. Choose one with a 32k context that fits the 6 GiB inference limit. Set branding, stack and budgets in [genie.config.json](genie.config.json).
3. Run preparation with network access to fetch pinned tools, build the offline images and populate the vulnerability databases. Refresh the databases at least weekly.

```sh
node dist/cli/index.js prepare
node dist/cli/index.js doctor
```

Resolve any readiness failures before proceeding. Then submit an original request.

```sh
node dist/cli/index.js wish "Build a task tracker with due dates and search" --mode software --approve
```

For authorized references, follow [the manifest guide](README.md#inputs-and-approval). For a local MCP client, adapt the absolute paths in [the stdio example](configs/examples/mcp.json). Keep the client local and grant approval from Studio or the CLI.

## Verify the checkout

```sh
npm run verify
```

The [verification report](docs/verification.md) lists additional checks, prerequisites and limitations. The [capability matrix](CAPABILITIES.md) identifies which features require Docker, creative tools or inference.
