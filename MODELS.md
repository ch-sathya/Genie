# Choose and run a model

Genie can use a local instruction-tuned GGUF, a compatible local server, an HTTPS inference API or the model in an MCP client. For chat and planning choose an Instruct model with reliable JSON output. On a phone, the simplest option is to sign in to [Render Studio](DEPLOYMENT.md) and run inference on a server.

## Starting points

These are conservative starting points for Q4_K_M weights. They assume short contexts and one active job. Memory for Windows, IDEs, browsers, other applications, the model's context cache and temporary buffers comes out of the same budget. Only the desktop 1.5B and 3B configurations have been [measured here](docs/verification.md).

| Device and installed memory | Model to try | Starting context |
|---|---|---|
| Phone, 4 GB | Server inference preferred. [0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF) in a compatible mobile runner for short experiments | 1,024 |
| Phone, 6?8 GB | [1.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF) in a separate mobile runner | 2,048 |
| Laptop or PC, 8 GB | [1.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF) | 2,048?4,096 |
| Laptop or PC, 12 GB | [3B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF) | 4,096 |
| 16 GB | [7B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF) | 4,096 |
| 24?32 GB | [14B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-14B-Instruct-GGUF) | 4,096?8,192 |
| 48?64 GB and above | [32B Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-32B-Instruct-GGUF) | 8,192 |
| GPU workstation | Choose weights and KV cache that fit actual free VRAM. Test 7B on 8 GB VRAM, 14B on 16 GB or 32B on 24 GB with short contexts | 4,096 first |
| Low-memory server | Hosted inference through a compatible API | Match the provider |

Phone suggestions describe standalone inference experiments. Studio's native runtime is a desktop Node application. See [llama.cpp on Android](https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md) for a separate runtime. On iOS or Android the cloud browser interface needs no local weights.

## Windows native CPU setup

1. Install Node 24 x64 and run `npm run setup:local` from the trusted project folder. It installs dependencies, builds Studio, verifies the bundled 1.5B download and requests a readiness response.
2. Optionally run `npm run model:upgrade` to download the separate 3B file. Compare with `npm run model:benchmark -- --report-only`. Look at `.genie/idle-benchmark.json`. To allow an automatic switch after the benchmark gates pass use `npm run model:benchmark`.
3. For a larger model, select the official file page linked above, review license and hardware requirements and obtain its published SHA-256. Download the matching GGUF into `models/`. If it is split, use the publisher's supported merge instructions and verify every original shard. Do not rename a partial download as a complete model.
4. Run `Get-FileHash .\models\chosen.gguf -Algorithm SHA256` in PowerShell and compare the entire digest. Keep the existing fallback file. Point the inference section of `genie.config.json` at the verified new file.

```json
{
  "provider": "llama.cpp",
  "runtime": "native",
  "modelPath": "./models/chosen.gguf",
  "network": false,
  "contextSize": 4096,
  "threads": 4
}
```

5. Run `npm run model:test`, then `npm run studio`. Try one planning request and check its correctness. The built-in setup downloader is for bundled files only. Use `npm run build` and `npm run model:test` for custom models.
6. Reapprove existing inputs after configuration changes. Start at two or four CPU threads, leave cores for the UI, and reduce context if memory runs low. Avoid concurrent Java analysis. If a model cannot load, restore the previous path. The built-in recoverable fallback applies only to the bundled 3B path.

## GPU and remote inference

The in-process native loader uses CPU. For GPU acceleration start a compatible external model server configured for your hardware. For example, with a GPU-enabled [llama.cpp server](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) already installed, run this in one terminal.

```powershell
llama-server -m .\models\chosen.gguf --host 127.0.0.1 --port 8080 -c 4096 -ngl 99 --alias genie-local
```

Check the server logs for actual offload and remaining memory. Reduce the GPU layers if allocation fails. In a second PowerShell window use the same served alias and context.

```powershell
$env:GENIE_PROVIDER = "openai"
$env:GENIE_MODEL = "genie-local"
$env:GENIE_ENDPOINT = "http://127.0.0.1:8080/v1/chat/completions"
$env:GENIE_CONTEXT = "4096"
Remove-Item Env:GENIE_API_KEY -ErrorAction SilentlyContinue
npm run model:test
npm run studio
```

For a hosted API use [provider instructions](docs/providers.md) and a private key. For Render use [cloud settings](DEPLOYMENT.md). Restart from a clean terminal to return to native mode. A model may return a correct readiness word yet still make factual or reasoning errors. Check conclusions against the cited evidence.
