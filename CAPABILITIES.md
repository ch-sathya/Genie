# Genie capabilities

The table covers local operation. The [cloud deployment](DEPLOYMENT.md) provides authenticated chat, planning and conversation management only.

[Windows Analysis Lab](docs/analysis-lab.md) covers Ghidra, JADX, ILSpy, UEFI, debug diagnostics and the optional 3B Instruct benchmark.

Start with [How to run Genie](HOW_TO_RUN.md). Each row describes a supported workflow and what must be available locally.

| Goal | What Genie delivers | Requirements beyond the Node.js installation |
| --- | --- | --- |
| Chat and draft plans | Structured plans with acceptance checks | [Configured inference](docs/providers.md) through GGUF, OpenAI-compatible, Anthropic or Ollama APIs |
| Investigate evidence | Search, inferred links, source citations, next steps and exports | Approved analysis run and Node 24, optional Python 3.12 for AST extraction |
| Compare runs | Added and removed observations with source locations | Two approved, readable snapshots in Studio, CLI or MCP |
| Build and play a maze | Seeded board, themes, collectible and path validation, offline HTML and reproducible JSON | Modern browser, no LLM or Docker |
| Inspect file formats | Bounded source, package and binary declaration candidates | Approved manifest, subject to [format limits](docs/rea-comparison.md) |
| Play Snake | Standalone browser game bundled with Genie | A modern browser |
| Inspect authorized references | Evidence records, inferred relationships, limitations and unknowns from requirements, source, HAR, Playwright traces and JSON logs | Approved input manifest |
| Generate software | Web, API, full-stack or library source using JavaScript, TypeScript or Python, with a verified build and manual release workflow | Configured inference, prepared Docker images and current advisory databases |
| Work with another local coding agent | Module plans, scoped MCP tasks, submissions, review and resumable verification | A planned engineering run and trusted local MCP client |
| Create 2D graphics | Layered SVG, PNG, JPEG and simple animated MP4 output | Bubblewrap, Inkscape and FFmpeg |
| Render 3D scenes | Primitive meshes, lighting, camera, materials, animation, Blender project, GLB and rendered frames or video | Bubblewrap, Blender with CPU Cycles and FFmpeg |
| Deliver edited video or audio | Timed clips, fades, overlays, captions, mixed audio, MP4, WebM, MP3 or WAV, with project data and checks | Approved media, Bubblewrap, FFmpeg, ffprobe and fonts |
| Edit interactively | Local timeline with multiple tracks, trim, split, dissolve, position keys, color, gain, preview, undo, redo and autosave | Browser playback support and the native video tools for export |
| Package the editor | Branded standalone editor ZIP with bundled client and server, source, lockfile, notices and SBOM | Prepared Docker tools and advisory databases for release checks |
| Create and reuse a skill | Versioned JSON table transformations with regression tests and content hashes | Bubblewrap and Python for explicit definitions, plus configured inference for synthesis |

## Choosing an interface

- **Studio** supports approved attachments, follow-up requests, progress, local history, artifact downloads and previews. Generated web apps are previewed through a browser snapshot.
- **CLI** supports automation, manifest approval, explicit recipes and checkpoint recovery. Run `node dist/cli/index.js --help` for the command list.
- **MCP** exposes [typed tools](configs/schemas/tools.json) over stdio. The server can start an approved wish, inspect progress, cancel work, check skills and list verified delivery paths. It cannot approve new inputs.

## Current boundaries

- Free-form interpretation and repair need a configured model. The [sample projects](examples/wishes/) can run from explicit definitions without inference.
- Media editing uses supplied clips and timing instructions. Supply caption text and timestamps. The model receives media metadata and cannot inspect the visual content or transcribe speech.
- New reusable skills use the approved [table operations](configs/schemas/skill.json). They cannot install new tools or run arbitrary plugins.
- The software release gates include build, type, lint, behavioral, dependency, static analysis, secret and licensing checks. [Review the security boundaries](SECURITY.md) before deployment. Passing fixtures does not establish equivalence to a commercial product.
- Generated outputs remain local by default. GitHub workflows require manual dispatch on code the operator chooses to share.

See [Studio and local wishes](docs/wishes.md) for formats and limits, [large projects](docs/large-projects.md) for agent handoff, and [verification results](docs/verification.md) for tested scenarios and remaining production checks.
