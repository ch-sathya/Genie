# Verification record

## Deployment checks

Run `npm run verify`, `npm run test:cloud`, `npm run test:cloud:browser` and `npm run test:studio`. The HTTP tests cover the configured host and origin, login failure limits, session expiry, secure cookies, unauthenticated liveness, blocked engineering actions, input limits, chat storage and a simulated HTTPS provider. The Edge cloud test runs the compiled CLI with a random secret, a wildcard listener and a simulated HTTPS browser origin. It never sends chat to a paid service. Test a real TLS endpoint after deployment.

Run `npm audit --omit=dev` for the production package tree. The scoped tar override under cmake-js replaces its old archive dependency. Recheck it when upgrading node-llama-cpp. The separate `npm run security` gate requires prepared Linux rootless Docker, seccomp, scans and advisory data.

## Windows Analysis Lab checks

The local Windows test suite exercised Java, DEX and a locally compiled unsigned APK with a declared permission, ILSpy on a C# assembly, .NET runtime counters on a temporary test process, Ghidra pseudocode on its native Windows host and a synthetic UEFI volume. No Android device was connected. ELF, Mach-O and production firmware remain unverified. Use the [Lab guide](analysis-lab.md) for repeatable commands.

On a Ryzen 5 4600H with 7.4 GiB usable RAM, an idle run of the three-part prompt took 10.8 to 12.6 seconds with Qwen2.5-Coder 1.5B Instruct and 16.0 to 26.2 seconds with 3B Instruct. Each configuration scored one of three. Both computed the expression correctly, then failed to separate a declared permission from observed use and failed the requested build ordering. These are measurements of one structured prompt across four resource configurations. They do not establish general model quality.

## Native Windows checks

The updated Windows suite passed 42 tests on Node 24.12.0. The Edge workflow exercised Studio navigation, the editor, snapshot comparison, evidence search and exports, and playable maze generation across six widths from 320 to 1366 pixels. The game test walks a valid route using the rendered controls, checks the win state, restarts and opens the downloaded HTML offline. Run `npm run verify` and `npm run test:studio` to repeat the checks. This is not an assessment of every browser, live provider, editor codec or Linux release gate.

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
