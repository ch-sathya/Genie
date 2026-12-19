# What Genie and REA can build

This comparison covers selected source, contracts and documentation at [REA revision 700259b](https://github.com/morluto/rea/tree/700259bc252939d7edad93ee512e1088cbf9d46c). It is a source review. We did not run REA or independently reproduce third-party demos.

| Question | REA | Genie |
| --- | --- | --- |
| Who implements the feature? | A coding agent uses REA’s evidence and tools. [Workflow](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/README.md#how-rea-works) | A configured GGUF or API model, a trusted local coding agent over MCP, or both in one run. |
| Which inputs are supported? | Providers cover native, managed, web, mobile and recorded behavior analysis. [Provider composition](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/src/composition/capabilityServices.ts) | Authorized requirements, text, JS/TS/Python source, API declarations, HAR, traces, logs and ZIPs. No native binary analysis. |
| How does an agent guide work? | Investigation prompts and tools for gathering evidence and checking a finite reconstruction specification. [MCP prompts](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/docs/getting-started/mcp-prompts.md) | The analyst defines behavior checks and assigns source files to ordered modules. A restricted implementation server exposes only the selected run’s tasks, submissions, review, status and reports. |
| What gets delivered? | Capabilities vary by workflow. For example, desktop export can package an environment running the original program. [Desktop export](https://github.com/morluto/rea/blob/700259bc252939d7edad93ee512e1088cbf9d46c/docs/desktop-application-export.md) | Independently generated web applications, backend services or libraries with frozen acceptance checks and manual CI. |
| How much can be claimed? | The published showcases describe specific results. A [third-party music player demo](https://www.youtube.com/watch?v=jn4EPaYnB2k) describes building an original Spotify-style app with an agent. | Genie tests the specified behaviors. Passing those tests does not establish commercial product equivalence. |

## Investigation workflow

Genie adds MCP investigation prompts, snapshot comparison, guided next steps, SQLite search, inferred relationships, behavior citations and local report export. A Python AST helper identifies declarations, imports and literal route decorators. TypeScript shares approval rules, command contracts and run state across the UI and agent interfaces. Native llama.cpp handles CPU inference. REA's binary, mobile and managed-code providers remain outside this release.

## Practical examples

[Local music player](../examples/music.md) requests file import, search, playback, queue controls and saved playlists. [Drawing editor](../examples/editor.md) requests drawing, undo, redo and persistence. These are example prompts. Both can be changed without editing a generator template.

The integration fixture in [scripts/creative.mjs](../scripts/creative.mjs) exercises a smaller, precisely defined subset. It supplies original scripted model replies, submits the first module over an actual MCP stdio connection, resumes the remaining modules through the orchestrator, and runs the release gates in Docker. Chromium loads an in-memory WAV, checks the media clock during playback and pause, drags a stroke, samples a pixel, undoes the stroke and confirms transparency. It also checks title persistence. FastAPI tests reject an empty query and accept a valid one.

This test does not cover full playlist semantics, image format compatibility, professional editing tools, streaming rights, external service integrations, distributed scale or live GGUF output quality. Those require their own designs, data, runtime support and acceptance tests.
