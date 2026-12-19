# How Genie is built

Genie is a single-user Node.js application. The TypeScript source compiles to JavaScript with tsc. esbuild bundles two React frontends and a standalone timeline editor. The same Studio web service starts from the CLI or the Windows launcher. It has two deployment profiles.

```mermaid
flowchart TD
  Phone[Phone or browser] --> TLS[Render HTTPS proxy]
  TLS --> Public[Public host and origin checks]
  Public --> Login[Secret login and session]
  Login --> Cloud[Chat and planning only]
  Cloud --> API[Operator-configured HTTPS model]
  Cloud --> Store[Private conversation JSON]
  Desktop[Desktop Studio] --> Local[Loopback session]
  Local --> Chat[Assistant]
  Chat --> GGUF[Local CPU inference]
  Chat --> API
  Local --> Lab[Analysis Lab]
  Local --> Wishes[Wish orchestration]
  Local --> Commands[Approved commands]
  CLI[CLI and MCP stdio] --> Commands
  Commands --> Evidence[SQLite evidence and snapshots]
  Commands --> Build[Linux isolated builds]
  Wishes --> Output[Verified exports]
```

## Two ways to work

**Local Studio** binds to loopback by default. A random login fragment is exchanged for an HttpOnly session cookie. Signed-in users can inspect approved evidence, use desktop tools and submit wishes. The CLI and MCP share contracts for evidence, specification, implementation and review. [Engineering architecture](docs/architecture.md) covers the build pipeline and [Analysis Lab](docs/analysis-lab.md) covers the Java, Python and native providers.

**Render Studio** uses an exact public origin over HTTPS. A server-side allowlist confines requests to UI assets, login, logout, health checks, the minimal home response, conversations and chat. Planning uses the assistant's structured response mode. There is no tool invocation from model answers. The service starts without loading local model weights. The external model receives the current prompt and up to four previous exchanges.

## Data lifecycle

| Data | Storage and deletion |
|---|---|
| Wishes | Local state and approvals in .genie/wishes. Associated staged inputs live in .genie-requests. Deleting history preserves independent engineering runs and their inputs. |
| Exports | output/wish-ID. An explicit checkbox permits removal of verified artifacts. Unexpected files and checksum mismatches block export deletion. |
| Chats | Private JSON records under .genie/chat locally, .genie/cloud-chat by default on Render or GENIE_DATA_DIR on a mounted disk. Server-generated IDs and atomic replacements keep the file path independent of the chat title. |
| Temporary chats | React memory only until the conversation changes or the view closes. The selected provider still processes messages. |
| Cloud sessions | Random tokens held in process memory, invalidated by sign-out, expiry or restart. No credential persistence in the conversation store. |

## Engineering workflow

1. Install the pinned dependencies and run `npm run build`. The editor bundle and Studio assets are emitted under dist.
2. Start Studio with `npm start`. Configuration resolution is shared by serve and preview. An explicit port takes precedence over PORT and the local default.
3. For local engineering, approve a manifest, search evidence by ID and review inferences before requesting a plan. MCP clients can consume the same results. See the [REA workflow comparison](docs/rea-comparison.md).
4. Run `npm run verify` and the browser checks. Deploy the reviewed service through the [Render guide](DEPLOYMENT.md).

Cloud mode intentionally supports one process. Multi-user deployment would require identity isolation, independent quotas, shared session state and a separate security review.
