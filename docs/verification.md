# Verification record

## Standalone and agent workflows

A clean export on Windows with Node 24.12.0 passed npm ci with lifecycle scripts disabled, type checking, linting, compilation and 37 tests across eight files. The clean export delivered the bundled Snake game without weights, Docker or an external model. Tests include real MCP stdio negotiation, investigation prompts and snapshot comparison. Local HTTP fixtures exercise the OpenAI-compatible, Anthropic and Ollama adapters. They do not establish live service availability or model quality.

The separate live GGUF smoke test used Qwen2.5-Coder 1.5B Instruct Q4_K_M. Chat and a small single-behavior full-stack plan completed on Windows. Large specifications can exceed the 4096-token native context. The Linux release gates were not rerun during this Windows check.

## Previous Genie 2.0 Linux results

The release was exercised locally on Linux. The following results apply to the included fixtures and environment.

| Check | Observed result |
| --- | --- |
| `npm run verify` | 25 tests passed on Node 22.24.0 and 24.22.3, including type checking, linting and stdio MCP integration |
| `npm run security` | Gitleaks, bundled Semgrep policy and offline OSV checks passed |
| `npm run test:creative` | The four-module MCP exercise completed, including real browser input, canvas sampling, audio playback and API validation |
| `npm run test:wishes` | Studio login and approval, small-screen layout, 2D still and motion, 3D render, audio mixing, multi-track editing, standalone editor export and a full-stack app passed |
| Skill regression | The first incorrect transform failed its fixtures. The second implementation passed and the registry reused its exact version on the next job |
| Portable editor | The branded archive opened without an installation, exported an MP4 and rebuilt from the included lockfile using the offline npm cache |
| `genie doctor` | Blocked on a missing operator-supplied GGUF and llama.cpp image. The rootless Docker daemon also reported missing cgroup delegation |

The integration suites supply scripted responses at the model boundary. They exercise the real filesystem, tool contracts, sandboxed execution, renderers, Docker builds, verification gates and browser controls. They do not measure the ability of a particular GGUF to interpret arbitrary prompts or generate working applications.

Before production use, install the pinned inference image, choose a licensed local instruction-tuned GGUF, confirm resource enforcement on the host, and run the [live acceptance examples](wishes.md#mcp-and-verification) against that setup. Evaluate output quality, deployment hardening and load limits for the intended application.
