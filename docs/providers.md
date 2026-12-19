# Configure inference

Genie uses the process environment of the CLI, Studio or MCP server. Set variables before launching that process. No environment file is loaded automatically. The default uses the GGUF configuration in `genie.config.json`. Choosing an API provider explicitly overrides the GGUF settings, including its offline flag, for this process. API selection never falls back to the desktop GGUF. The bundled 3B native path can retry the installed 1.5B model on loading or memory errors. See [model sizing](../MODELS.md) and [cloud-specific restrictions](../DEPLOYMENT.md).

| GENIE_PROVIDER | Protocol | Default full endpoint |
| --- | --- | --- |
| `gguf` or unset | llama.cpp, native or Docker | No HTTP service |
| `ollama` | [Ollama Chat](https://docs.ollama.com/api/chat) | `http://127.0.0.1:11434/api/chat` |
| `openai` | [Chat Completions](https://platform.openai.com/docs/api-reference/chat/create) | `https://api.openai.com/v1/chat/completions` |
| `anthropic` | [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create) | `https://api.anthropic.com/v1/messages` |

Set `GENIE_MODEL` to an actual model ID available on your server. Use `GENIE_ENDPOINT` for the complete request URL of a compatible server or gateway. `GENIE_CONTEXT` defaults to 32768 tokens for API providers. Set it to the model's supported context. The request allowance includes a conservative estimate of the prompt and schema. Small contexts may reject larger requests.

## Local server in Windows CMD

Start your model server separately and replace the example model ID. Use a new terminal or clear any unrelated endpoint and key first.

```cmd
set "GENIE_PROVIDER=ollama"
set "GENIE_MODEL=your-installed-model"
set "GENIE_API_KEY="
set "GENIE_ENDPOINT="
npm run model:test
npm run studio
```

For a local Chat Completions server, set `GENIE_PROVIDER=openai` and `GENIE_ENDPOINT=http://127.0.0.1:1234/v1/chat/completions`. Change the port and path to match your server. You can use the same settings in the environment of an MCP server.

## Hosted provider in PowerShell

Only send data that the operator is authorized to share with that provider. In a fresh PowerShell 7 terminal, set your model and enter the key at the masked prompt. Change `openai` to `anthropic` for Claude Messages.

```powershell
$env:GENIE_PROVIDER = "openai"
$env:GENIE_MODEL = "your-model-id"
$env:GENIE_API_KEY = Read-Host "Provider API key" -MaskInput
npm.cmd run model:test
node dist/cli/index.js chat "Draft an implementation plan for a stopwatch" --plan
```

For a POSIX shell, export the same variables and supply the key through your secret manager. To return to offline inference, restart in a clean environment or set `GENIE_PROVIDER=gguf`. Clear unused keys and endpoint overrides before switching servers. A supplied key is sent to the configured endpoint, including loopback. Remote endpoints require HTTPS and a key. Credentials in URLs, query parameters and redirects are rejected.

## What crosses the boundary

Chat sends your message and up to four previous exchanges. Other requests can include approved observations, task descriptions, generated code, file metadata, schema constraints and diagnostics. Keys stay out of Genie settings and approval records. An MCP client may also forward results to its own model. Keep the client trusted. Inference requests may incur charges. Changing the provider, model, endpoint or context requires new approvals.

`npm run doctor` checks configuration and prerequisites. `npm run model:test` sends a real prompt. A successful reply verifies connectivity and a small structured response. Complex generation needs a model capable of producing schema-conforming JSON. If the endpoint returns an error, check the exact URL, model ID, authentication and context limit. Responses are bounded to 1 MiB. The model never chooses the endpoint or receives direct shell access.
