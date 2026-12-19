# Architecture

Both entrypoints use the same Zod contracts and command handlers. The orchestrator records stage transitions and checkpoint revisions separately from run status.

```mermaid
flowchart TD
  CLI[CLI] --> Commands
  MCP[Local MCP server] --> Commands
  Commands --> Authorization
  Authorization --> Parsers[Bounded static analysis]
  Parsers --> Evidence
  Evidence --> Analyst[Analyst session]
  Analyst --> Boundary[Clean specification and acceptance checks]
  Boundary --> Planner[Behavior and module plan]
  Planner --> Generator[Fresh generation session]
  Planner --> Builder[Run-scoped local coding agent]
  Builder --> Candidate
  Generator --> Candidate[Validated source revision]
  Candidate --> Gates[License, IP, secret, SAST and dependency checks]
  Gates --> Build[Offline build and acceptance tests]
  Build -->|Pass| Publish[Atomic local output]
  Build -->|Repairable| Generator
  Gates -->|Repairable| Generator
  Gates -->|Blocked| Report
```

## Data ownership

The operator supplies a trusted configuration and reviews each manifest. A local SHA-256 receipt binds the input paths, roles, content, configuration and permission metadata. Stored evidence includes artifact identities, locations and extractors. Dependency and event links remain inferences. Missing coverage and unresolved observations are separate fields.

The analysis worker has a 60-second deadline and a 384 MiB V8 old-generation limit. The implementation caps manifest size, file counts, input bytes, expanded ZIP contents and fact counts. References never become executable build inputs. Raw source files remain outside model containers. The analyst sees extracted observations, which can include prose and identifier names. The implementation model receives only the checked specification, branding, generation contract, its prior files and repair diagnostics.

The shared model interface selects native CPU inference, Docker llama.cpp or an explicitly configured API protocol. Only Docker inference starts a container with a read-only GGUF and private Unix socket. The endpoint adapter validates replies against the same task schemas and refuses redirects. Approval hashes include the endpoint settings and exclude the key. Genie reserves a conservative token allowance before a request, then reconciles reported usage. There is no remote model fallback. Source responses are restricted to target-specific application directories. Genie owns toolchain settings, workflow files, dependency catalogs, scripts and acceptance checks.

## Execution and failure handling

The journal follows `created → analyzed → specified → planned → generated → verified → finalized`. Direct single-behavior runs can skip the planning stage. See [module handoff and repair](large-projects.md). At each transition an atomic JSON checkpoint replaces the current state. Repairs create numbered source revisions. A process lock prevents ordinary simultaneous writers. Stale owners can be reclaimed after the process exits. Cancellation interrupts active subprocesses and removes their containers. An abrupt machine shutdown may leave a staging directory or detached container, so inspect local state before reclaiming disk.

Runs use a fresh candidate directory and disposable writable container storage. The host candidate is mounted read-only. The full-stack browser test sends requests to an actual local backend through Vite's development proxy. The source repository is published by rename only after authorization is checked again. Keep output and run state on one filesystem.

External operations are limited to explicit preparation and optional, manually dispatched CI. Container images are pinned by digest where specified in the runtime catalog. Database locks and npm package integrity metadata travel with generated code. The retained SBOM is a JSON inventory of resolved packages, ecosystems, versions and license declarations.

## Wishes and Studio

CLI and Studio can approve a wish. MCP can execute an existing approval. Each frontend enters the same coordinator in `src/wishes`. It binds a versioned request to immutable snapshots and resolves a capability using explicit choices, deterministic routing or a model decision. The software route enters the original engineering pipeline above. Editor packaging uses a fixed subset of source, a pruned npm lockfile and an independent browser smoke test. The Studio process serves checked artifacts and a browser snapshot of generated software. It never imports the generated application into its authenticated origin.

`src/media` defines the versioned scene, vector, audio and timeline contracts, compiles bounded native operations and verifies the outputs. `src/skills` owns the capability catalog, declarative transform language, isolated fixture checks and content-addressed versions. All native launches go through `src/sandbox`. Wish checkpoints record elapsed time, model usage, repair attempts, stages, child engineering run and final hashes. The coordinator copies only declared outputs to a new release directory and atomically renames it. Private snapshots and failed attempts stay outside the delivery tree.

See [Studio and local wishes](wishes.md) for command examples and current limits.
