# REA coverage review

**Genie has partial coverage.** This review compares [REA's supported targets](https://github.com/morluto/rea/blob/main/docs/reference/supported-targets.md) and [workflow](https://github.com/morluto/rea#how-rea-works) with this checkout. The comparison uses documentation and local tests, without running REA. A detected header or a file list does not establish program behavior.

| Area | Genie today | Remaining gap |
| --- | --- | --- |
| Investigation | Approved snapshots, evidence IDs, static relationships, search, CLI and Studio comparison, Markdown and JSON reports | Importing external evidence and reproducing entire recorded environments |
| Host agents | MCP prompts, scoped build tasks, structured tool responses, CLI and Studio | REA-specific provider orchestration and session contracts |
| Desktop and native files | Bounded PE, little-endian Mach-O and ELF header fields, CLR indicator, WebAssembly and Java class version candidates. Lab provides bounded Ghidra pseudocode, call relationships and ILSpy C# | Full symbol recovery, managed resource browsing and dynamic instrumentation |
| Web and Electron | JS and TS syntax, imports, framework route and interaction candidates, HTML element attributes, CSS selectors, source map names, HAR and trace event order | Live browser instrumentation, captured site replay and desktop exports |
| Mobile and packages | ZIP directory inventory for APK, AAB, AAR, JAR, IPA, HAP, wheels, NuGet and extension packages. DEX header counts. Optional JADX Java and XML previews, ADB debug sampling and .NET counters. Java, Kotlin, C#, Rust and Go declaration candidates | Signing verification, full runtime coverage and device testing |
| Models and media | GGUF header totals, safetensors declarations, SQLite, GLB, DDS, RIFF, Ogg, SWF and Godot PCK headers | Complete tensor layouts, specialized formats, extraction and emulation |
| Firmware, console formats and live protocols | UEFI volume and basic FFS inventory, filesystem signature candidates | Specialized decoding, packet capture, live devices and firmware workflows |

## Deployment boundary

The comparison describes the desktop CLI, MCP server and Studio. The Render profile accepts chat and planning only. It exposes no engineering or analysis tools and cannot connect to a user's desktop workspace.

## Reading the evidence

Use a requirements document and list other files as references in an approved manifest. Files are bounded by the existing manifest limits, including 16 MiB per direct input and 32 MiB total. Packages list up to 100 entries plus selected metadata filenames, with a maximum of 150 listed entries. Package members are never launched. Current GGUF weights are checked separately by reading 24 bytes in Model manager. Large installed weights need no reference upload.

Static HTML, style and non-JS source matches are candidates. Minification, comments, aliases and multiline constructs can affect results. Verify important behavior against independent observations. Changes to extractor behavior may require analyzing an older input again before resuming a checkpoint.

## Earlier source review

This comparison covers selected source, contracts and documentation at [REA revision 700259b](https://github.com/morluto/rea/tree/700259bc252939d7edad93ee512e1088cbf9d46c). It is a source review. We did not run REA or independently reproduce third-party demos.

| Question | REA | Genie |
| --- | --- | --- |
| Who implements the feature? | A coding agent uses REA’s evidence and tools. [Workflow](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/README.md#how-rea-works) | A configured GGUF or API model, a trusted local coding agent over MCP, or both in one run. |
| Which inputs are supported? | Providers cover native, managed, web, mobile and recorded behavior analysis. [Provider composition](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/src/composition/capabilityServices.ts) | Authorized requirements, text, JS/TS/Python source, API declarations, HAR, traces, logs and ZIPs. The table above lists the additional format readers and their limits. |
| How does an agent guide work? | Investigation prompts and tools for gathering evidence and checking a finite reconstruction specification. [MCP prompts](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/docs/getting-started/mcp-prompts.md) | The analyst defines behavior checks and assigns source files to ordered modules. A restricted implementation server exposes only the selected run’s tasks, submissions, review, status and reports. |
| What gets delivered? | Capabilities vary by workflow. For example, desktop export can package an environment running the original program. [Desktop export](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/docs/desktop-application-export.md) | Independently generated web applications, backend services or libraries with frozen acceptance checks and manual CI. |
| How much can be claimed? | The published showcases describe specific results. A [third-party music player demo](https://www.youtube.com/watch?v=jn4EPaYnB2k) describes building an original Spotify-style app with an agent. | Genie tests the specified behaviors. Passing those tests does not establish commercial product equivalence. |

## Investigation workflow

Genie adds MCP investigation prompts, snapshot comparison, guided next steps, SQLite search, inferred relationships, behavior citations and local report export. A Python AST helper identifies declarations, imports and literal route decorators. TypeScript shares approval rules, command contracts and run state across the UI and agent interfaces. Native llama.cpp handles CPU inference. [Analysis Lab](analysis-lab.md) runs separate local providers with per-job authorization. Only the manifest workflow feeds persistent investigation snapshots.

## Practical examples

[Local music player](../examples/music.md) requests file import, search, playback, queue controls and saved playlists. [Drawing editor](../examples/editor.md) requests drawing, undo, redo and persistence. These are example prompts. Both can be changed without editing a generator template.

The integration fixture in [scripts/creative.mjs](../scripts/creative.mjs) exercises a smaller, precisely defined subset. It supplies original scripted model replies, submits the first module over an actual MCP stdio connection, resumes the remaining modules through the orchestrator, and runs the release gates in Docker. Chromium loads an in-memory WAV, checks the media clock during playback and pause, drags a stroke, samples a pixel, undoes the stroke and confirms transparency. It also checks title persistence. FastAPI tests reject an empty query and accept a valid one.

This test does not cover full playlist semantics, image format compatibility, professional editing tools, streaming rights, external service integrations, distributed scale or live GGUF output quality. Those require their own designs, data, runtime support and acceptance tests.
