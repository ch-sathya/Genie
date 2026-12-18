# How to run Genie

## Start Studio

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
2. Place an authorized, instruction-tuned GGUF model at `models/model.gguf`. Choose one with a 32k context that fits the 6 GiB inference limit. Set branding, stack and budgets in [genie.config.json](genie.config.json).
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
