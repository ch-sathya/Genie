# Analysis Lab for native Windows

Open **Start Genie.cmd**, choose **Tool manager** to check installed providers, then choose **Analysis Lab**. Pick a trusted local fixture or your own running debug app. Authorize the selected target and start the analysis. Use the evidence filter, export Markdown or JSON, or send a short excerpt to the configured assistant. The last report stays in the current browser tab until cleared, replaced or reloaded. Lab observations are separate from the persistent Investigation snapshots.

## Installation

Use Node 24 and Python 3.12 on Windows x64. Install from a trusted checkout. From the repository root run the following in PowerShell.

```powershell
npm run setup:local
npm run tools:install
node dist/cli/index.js tools doctor
npm run model:upgrade
npm run model:benchmark
npm run studio
```

The tool installer downloads versioned Windows packages into ignored local directories. The Java, JADX and Ghidra archives use SHA-256, the SDK uses SHA-512, and the Android ZIPs use Google's repository SHA-1 checksums. The SDK installs pinned ILSpy and dotnet-counters NuGet tools. Review upstream licenses before redistribution. No user PATH changes are required. Tool manager reports file detection. Run `npm run test:lab` for functional checks. The test creates its own throwaway programs under .cache.

## Architecture

```mermaid
flowchart TD
  UI[React Studio] --> Core[Node.js / TypeScript]
  CLI[CLI] --> Core
  Core --> Lab[Consent and bounded worker jobs]
  Lab --> Java[Ghidra Java bridge and JADX]
  Lab --> Managed[ILSpy and .NET counters]
  Lab --> Python[Python UEFI parser]
  Lab --> Device[ADB debug diagnostics]
  Lab --> Report[Searchable evidence report]
  Report -->|Explicit excerpt| AI[llama.cpp or configured provider]
```

## CLI examples

Paths are workspace relative. Use forward slashes. The original `analyze` manifest workflow remains available.

```powershell
node dist/cli/index.js lab analyze native .cache/lab-fixtures/bin/Debug/net10.0/Demo.exe --approve
node dist/cli/index.js lab analyze dotnet .cache/lab-fixtures/bin/Debug/net10.0/Demo.dll --approve
node dist/cli/index.js lab analyze android .cache/lab-fixtures/demo.jar --approve
node dist/cli/index.js lab analyze firmware .cache/lab-fixtures/demo.fd --approve
node dist/cli/index.js lab analyze trace references/sample.log --approve
node dist/cli/index.js runtime monitor --dotnet 1234 --approve
node dist/cli/index.js runtime monitor --android com.example.debug --approve
```

Replace example targets with your own. Use the PID of a running .NET app you control. Android requires one authorized device, USB debugging, and an already running debuggable package. Genie reads memory samples and recent process logs. No app is installed or launched by this monitor.

## Limits

- Providers run under your Windows account. Only analyze trusted fixtures or your own software. These tools are outside the Linux build sandbox. Do not use them on unknown or hostile files. Ghidra needs a checkout path without dot-prefixed directory components.
- One direct input up to 16 MiB, four minutes per job, preview up to 1,500 lines. Ghidra attempts up to 40 functions. JADX previews Java and XML. ILSpy returns C# text. Decompiled code is approximate.
- Firmware inspection checks UEFI volume headers and checksums, lists basic FFS components and identifies possible filesystem signatures. No unpacking, flashing or emulation. Trace mode previews lines, without replay.
- Reports can include proprietary source and sensitive diagnostic details. Redaction is best effort. Check excerpts before using an external model. The local GGUF provider works offline after setup.
- Avoid running model benchmarks during analysis. The 3B upgrade downloads a separate verified file. The benchmark scores a short coding expression, evidence interpretation and build ordering with two or four threads and 2,048 or 4,096 tokens. It requires two perfect scores and a candidate under 90 seconds with at least 512 MiB free. Inspect `.genie/benchmark.json`. Use `npm run model:benchmark -- --report-only` for a non-switching run. Reapprove inputs after model settings change. A recoverable model loading or allocation failure on the bundled 3B path retries the installed 1.5B model.
